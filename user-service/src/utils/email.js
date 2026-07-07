const { config } = require("../config");
const logger = require("../config/logger");
const { InternalServerError } = require("./error");

const sgMail = require("@sendgrid/mail");
sgMail.setApiKey(config.SENDGRID_API_KEY);
const minutes = (config.OTP_TTL || 300) / 60;
const from = {
  email: config.MAIL_SEND,
  name: "IRCTC",
};
const trackingSettings = {
  clickTracking: {
    enable: false,
    enableText: false,
  },
  openTracking: {
    enable: false,
  },
  subscriptionTracking: {
    enable: false,
  },
};

async function sendEmail(msg) {
  try {
    const [response] = await sgMail.send(msg);
    const messageId = response.headers["x-message-id"];

    logger.info(
      `SendGrid email accepted: status=${response.statusCode}, messageId=${messageId}, to=${msg.to}`,
    );
    return {
      messageId,
      statusCode: response.statusCode,
    };
  } catch (error) {
    const sendgridErrors = error.response?.body?.errors;
    const details = sendgridErrors || error.message;

    logger.error(`SendGrid email failed: ${JSON.stringify(details)}`);
    throw new InternalServerError(
      "Unable to send email right now",
      "EMAIL_SEND_FAILED",
    );
  }
}

async function sendOtpEmail(email, otp) {
  const msg = {
    to: email,
    from,
    replyTo: config.MAIL_SEND,
    subject: "Your verification code",
    text: `Your verification code is ${otp}. This code will expire in ${minutes} minutes. If you did not request this code, you can ignore this email.`,
    trackingSettings,
    html: `
     <div style="
          font-family: Arial, sans-serif; 
          max-width: 420px; 
          margin: auto; 
          padding: 20px; 
          border: 1px solid #e5e5e5; 
          border-radius: 10px; 
          background: #ffffff;
      box-shadow: 0 4px 10px rgba(0,0,0,0.05);
     ">
          <div style="text-align: center; margin-bottom: 20px;">
               <h2 style="color: #4A3AFF; margin: 0;">Irctc</h2>
          </div>

          <p style="font-size: 16px; color: #333;">
               Hi,
          </p>

          <p style="font-size: 16px; color: #333;">
               Use this verification code to complete your sign up:
          </p>

          <div style="
               text-align: center; 
               margin: 30px 0;
          ">
               <div style="
                    display: inline-block; 
                    padding: 14px 26px; 
                    font-size: 32px; 
                    letter-spacing: 8px; 
                    font-weight: bold; 
                    background: #F4F4FF; 
                    border-radius: 8px; 
                    color: #4A3AFF;
                    border: 1px solid #e0e0ff;
               ">
                    ${otp}
               </div>
          </div>

          <p style="font-size: 15px; color: #555;">
               This code will expire in <strong>${minutes} minutes</strong>.
          </p>

          <p style="font-size: 15px; color: #555;">
               If you did not request this code, you can ignore this email.
          </p>

          <hr style="border: none; border-top: 1px solid #eee; margin: 25px 0;" />

          <p style="font-size: 14px; color: #888; text-align: center;">
               <strong>Team Irctc</strong>
          </p>
     </div>`,
  };

  return sendEmail(msg);
}

async function verifyOtpEmail(meta) {
  const msg = {
    to: meta.email,
    from,
    replyTo: config.MAIL_SEND,
    subject: "Your email has been verified",
    text: `Hi ${meta.firstName}, your Irctc account has been successfully created and verified.`,
    trackingSettings,
    html: `
     <div style="
          font-family: Arial, sans-serif; 
          max-width: 420px; 
          margin: auto; 
          padding: 20px; 
          border: 1px solid #e5e5e5; 
          border-radius: 10px; 
          background: #ffffff;
          box-shadow: 0 4px 10px rgba(0,0,0,0.05);
     ">
          <div style="text-align: center; margin-bottom: 20px;">
               <h2 style="color: #4A3AFF; margin: 0;">Irctc</h2>
          </div>

          <p style="font-size: 16px; color: #333;">
               Hi <strong>${meta.firstName}</strong>
          </p>

          <p style="font-size: 16px; color: #333;">
               Your account has been successfully created and verified.
          </p>

          <div style="
               text-align: center; 
               margin: 25px 0;
          ">   
               <a href="https://Irctc.com/login" 
                    style="
                    display: inline-block;
                    padding: 12px 22px;
                    background: #4A3AFF;
                    color: white;
                    font-size: 16px;
                    font-weight: bold;
                    text-decoration: none;
                    border-radius: 6px;
               ">
                    Login to Your Account
               </a>
          </div>

          <p style="font-size: 15px; color: #555;">
               If you did not create this account, please contact our support team immediately.
          </p>

          <hr style="border: none; border-top: 1px solid #eee; margin: 25px 0;" />

          <p style="font-size: 14px; color: #888; text-align: center;">
               <strong>Team Irctc</strong>
          </p>
     </div>`,
  };

  return sendEmail(msg);
}

module.exports = { sendOtpEmail, verifyOtpEmail };
