import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';

let snsClient;

export async function sendOtpSms(phone, code) {
  const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION;
  if (!region) {
    throw Object.assign(new Error('SMS delivery is not configured. Set AWS_REGION and AWS credentials.'), {
      status: 503,
      code: 'SMS_DELIVERY_UNAVAILABLE'
    });
  }

  snsClient ??= new SNSClient({ region });
  await snsClient.send(new PublishCommand({
    PhoneNumber: phone,
    Message: `Your VeloCity verification code is ${code}. It expires in 5 minutes.`,
    MessageAttributes: {
      'AWS.SNS.SMS.SMSType': { DataType: 'String', StringValue: 'Transactional' }
    }
  }));
}
