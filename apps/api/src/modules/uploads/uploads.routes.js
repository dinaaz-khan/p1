import { Router } from 'express';
import multer from 'multer';
import { v2 as cloudinary } from 'cloudinary';
import { mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireAuth } from '../../middleware/auth.js';
import { logAudit } from '../audit/audit.service.js';

export const uploadsRouter = Router();

const uploadsDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../uploads');
mkdirSync(uploadsDir, { recursive: true });

const ALLOWED_MIME = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp']
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 4 },
  fileFilter(_req, file, cb) {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      return cb(Object.assign(new Error('Only JPEG, PNG, and WebP images are allowed'), { status: 400 }));
    }
    cb(null, true);
  }
});

function hasCloudinaryConfig() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
  );
}

if (hasCloudinaryConfig()) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true
  });
}

async function storeFile(file, baseUrl) {
  if (hasCloudinaryConfig()) {
    const dataUri = `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
    const res = await cloudinary.uploader.upload(dataUri, {
      folder: 'velocity',
      resource_type: 'image'
    });
    return { url: res.secure_url, provider: 'cloudinary', publicId: res.public_id };
  }

  const { writeFile } = await import('node:fs/promises');
  const ext = ALLOWED_MIME.get(file.mimetype) || extname(file.originalname) || '.jpg';
  const filename = `${randomUUID()}${ext}`;
  await writeFile(resolve(uploadsDir, filename), file.buffer);
  return { url: `${baseUrl}/uploads/${filename}`, provider: 'local', filename };
}

uploadsRouter.use(requireAuth);

uploadsRouter.get('/status', (_req, res) => {
  res.json({
    provider: hasCloudinaryConfig() ? 'cloudinary' : 'local',
    cloudinaryConfigured: hasCloudinaryConfig(),
    maxFileSizeMb: 5,
    allowedTypes: ['image/jpeg', 'image/png', 'image/webp']
  });
});

uploadsRouter.post('/images', upload.array('images', 4), async (req, res, next) => {
  try {
    const files = req.files || [];
    if (!files.length) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Select at least one image file (JPEG, PNG, WebP)' } });
    }
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const uploaded = [];
    for (const file of files) {
      uploaded.push(await storeFile(file, baseUrl));
    }
    await logAudit({
      actorUserId: req.user.id,
      action: 'media.uploaded',
      entityType: 'upload',
      metadata: { count: uploaded.length, provider: uploaded[0]?.provider }
    });
    res.status(201).json({ files: uploaded });
  } catch (error) {
    next(error);
  }
});
