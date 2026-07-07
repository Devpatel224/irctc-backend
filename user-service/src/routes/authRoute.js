const express = require("express");
const { sendOtp, verifyOtp, login, rotateRefreshToken } = require("../controller/auth.controller");
const router = express.Router();

router.post("/send-otp", sendOtp);
router.post("/verify-otp", verifyOtp);
router.post("/login", login);
router.get("/refresh", rotateRefreshToken);

module.exports = router;
