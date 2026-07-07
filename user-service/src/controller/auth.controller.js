const { BadRequestError } = require("../utils/error");
const asyncHandler = require("../utils/asyncHandler");
const { config } = require("../config");
const authService = require("../services/auth.service");
const getDeviceFingerprint = require("../utils/deviceFingerprint");

exports.sendOtp = asyncHandler(async (req, res) => {
  const { firstName, lastName, email, password, confirmPassword } = req.body;

  if (!firstName || !lastName || !email || !password || !confirmPassword) {
    throw new BadRequestError("All fields are required");
  }

  if (password !== confirmPassword) {
    throw new BadRequestError("Passwords do not match");
  }

  const { otpSessionId, otp, emailResult } = await authService.sendOtp({
    firstName,
    lastName,
    email,
    password,
  });

  const responseBody = {
    success: true,
    message: "OTP sent successfully",
  };

  if (config.NODE_ENV !== "production") {
    responseBody.debug = {
      otp,
      sendgridMessageId: emailResult?.messageId,
      sendgridStatusCode: emailResult?.statusCode,
    };
  }

  res
    .cookie("otpSessionId", otpSessionId, {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      maxAge: config.OTP_TTL * 1000,
    })
    .status(200)
    .json(responseBody);
});

exports.verifyOtp = asyncHandler(async (req, res) => {
  const { otp } = req.body;
  const otpSessionId = req.cookies.otpSessionId;

  if (!otpSessionId || !otp) {
    throw new BadRequestError("OTP and otpSession is Missing");
  }

  const safeUser = await authService.verifyOtp(otpSessionId, otp);

  return res.status(201).json({
    success: true,
    message: "User created successfully",
    data: safeUser,
  });
});

exports.login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    throw new BadRequestError("Email and password are required");
  }

  const deviceId = getDeviceFingerprint(req);
  const { accessToken, refreshToken, loggedInUser } = await authService.login(
    email,
    password,
    deviceId,
  );
  res.cookie("accessToken", accessToken, {
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    maxAge: config.ACCESS_TOKEN_EXP_SEC * 1000,
  });
  res
    .cookie("refreshToken", refreshToken, {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      maxAge: config.REFRESH_TOKEN_EXP_SEC * 1000,
    })
    .status(200)
    .json({
      success: true,
      message: "Login successful",
      data: loggedInUser,
    });
});

exports.rotateRefreshToken = asyncHandler(async (req, res) => {
  const refreshToken = req.cookies.refreshToken;
  if (!refreshToken) {
    throw new BadRequestError("Refresh token is missing", "LOGIN_AGAIN");
  }

  const deviceId = getDeviceFingerprint(req);

  const { newAccessToken, newRefreshToken } =
    await authService.rotateRefreshToken(refreshToken, deviceId);

  res.cookie("accessToken", newAccessToken, {
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    maxAge: config.ACCESS_TOKEN_EXP_SEC * 1000,
  });
  res
    .cookie("refreshToken", newRefreshToken, {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      maxAge: config.REFRESH_TOKEN_EXP_SEC * 1000,
    })
    .status(200)
    .json({
      success: true,
      message: "Access and Refresh tokens reissued successfully",
    });
});
