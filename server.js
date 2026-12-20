
require("dotenv").config();

const express = require("express");
const nodemailer = require("nodemailer");
const cors = require("cors");
const { rateLimit } = require("express-rate-limit");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;

if (!process.env.SMTP_USER || !process.env.SMTP_APP_PASSWORD || !process.env.OTP_SECRET) {
    console.error("Missing SMTP or OTP environment variables in .env");
    process.exit(1);
}

app.use(cors({
    origin: ["http://127.0.0.1:5500", "http://localhost:5500"]
}));
app.use(express.json({ limit: "10kb" }));

app.use("/api/", rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 100,
    standardHeaders: "draft-7",
    legacyHeaders: false
}));

const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT),
    secure: process.env.SMTP_SECURE === "true",
    auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_APP_PASSWORD
    }
});

const otpStore = new Map();
const requestHistory = new Map();
const verifiedTokens = new Map();

const OTP_EXPIRY = 7.5 * 60 * 1000;
const TOKEN_EXPIRY = 10 * 60 * 1000;
const MAX_ATTEMPTS = 3;
const MAX_REQUESTS_PER_HOUR = 3;
const RESEND_COOLDOWN = 60 * 1000;

function cleanEmail(email) {
    return String(email || "").trim().toLowerCase();
}

function validEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function generateOTP() {
    return crypto.randomInt(100000, 1000000).toString();
}

function hashOTP(email, otp) {
    return crypto.createHmac("sha256", process.env.OTP_SECRET)
        .update(`${email}:${otp}`)
        .digest();
}

app.get("/", (req, res) => {
    res.send("YOURARENA OTP server is running!");
});

// SEND EMAIL OTP
app.post("/api/send-otp", async (req, res) => {
    try {
        const email = cleanEmail(req.body.email);

        if (!validEmail(email)) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid email address."
            });
        }

        const now = Date.now();

        const history = (requestHistory.get(email) || [])
            .filter(time => now - time < 60 * 60 * 1000);

        if (history.length >= MAX_REQUESTS_PER_HOUR) {
            return res.status(429).json({
                success: false,
                message: "Maximum 3 OTP requests per hour. Try later."
            });
        }

        const previous = otpStore.get(email);

        if (previous && now - previous.createdAt < RESEND_COOLDOWN) {
            return res.status(429).json({
                success: false,
                message: "Wait 60 seconds before requesting another OTP."
            });
        }

        const otp = generateOTP();

        await transporter.sendMail({
            from: `"YOURARENA" <${process.env.SMTP_USER}>`,
            to: email,
            subject: "Your YOURARENA verification code",
            text: `Your verification code is ${otp}. It expires in 7 minutes and 30 seconds. Never share it.`,
            html: `
                <div style="font-family:Arial;padding:25px">
                    <h2>Welcome to YOURARENA</h2>
                    <p>Your verification code is:</p>
                    <h1 style="letter-spacing:8px">${otp}</h1>
                    <p>This code expires in 7 minutes and 30 seconds.</p>
                    <p>Never share this code with anyone.</p>
                    <b>— Team YOURARENA</b>
                </div>
            `
        });

        otpStore.set(email, {
            hash: hashOTP(email, otp),
            createdAt: now,
            attempts: 0
        });

        verifiedTokens.delete(email);
        requestHistory.set(email, [...history, now]);

        res.json({
            success: true,
            message: "Verification code sent successfully."
        });

    } catch (error) {
        console.error("Email error:", error.message);
        res.status(500).json({
            success: false,
            message: "Unable to send OTP. Try again later."
        });
    }
});

// VERIFY EMAIL OTP
app.post("/api/verify-otp", (req, res) => {
    const email = cleanEmail(req.body.email);
    const otp = String(req.body.otp || "").trim();

    if (!validEmail(email) || !/^\d{6}$/.test(otp)) {
        return res.status(400).json({
            success: false,
            message: "Invalid email or OTP."
        });
    }

    const record = otpStore.get(email);

    if (!record) {
        return res.status(400).json({
            success: false,
            message: "No active OTP. Request a new one."
        });
    }

    if (Date.now() - record.createdAt > OTP_EXPIRY) {
        otpStore.delete(email);
        return res.status(400).json({
            success: false,
            message: "OTP expired. Request a new one."
        });
    }

    if (record.attempts >= MAX_ATTEMPTS) {
        otpStore.delete(email);
        return res.status(429).json({
            success: false,
            message: "Too many incorrect attempts. Request a new OTP."
        });
    }

    const submittedHash = hashOTP(email, otp);

    if (!crypto.timingSafeEqual(submittedHash, record.hash)) {
        record.attempts++;

        if (record.attempts >= MAX_ATTEMPTS) {
            otpStore.delete(email);
            return res.status(429).json({
                success: false,
                message: "Three incorrect attempts. Request a new OTP."
            });
        }

        return res.status(400).json({
            success: false,
            attemptsRemaining: MAX_ATTEMPTS - record.attempts,
            message: "Incorrect OTP."
        });
    }

    otpStore.delete(email);

    const verificationToken = crypto.randomBytes(32).toString("hex");

    verifiedTokens.set(verificationToken, {
        email,
        expiresAt: Date.now() + TOKEN_EXPIRY
    });

    res.json({
        success: true,
        message: "Email verified successfully!",
        verificationToken
    });
});

// CHECK EMAIL VERIFICATION PROOF
app.post("/api/check-email-proof", (req, res) => {
    const token = String(req.body.verificationToken || "");
    const record = verifiedTokens.get(token);

    if (!record || record.expiresAt < Date.now()) {
        verifiedTokens.delete(token);
        return res.status(400).json({
            success: false,
            message: "Email verification expired. Verify again."
        });
    }

    res.json({
        success: true,
        email: record.email
    });
});

// TEST GMAIL CONNECTION
app.get("/test-email", async (req, res) => {
    try {
        await transporter.verify();
        res.send("YOURARENA Gmail connection successful!");
    } catch (error) {
        console.error(error.message);
        res.status(500).send("Gmail connection failed.");
    }
});

app.listen(PORT, () => {
    console.log(`YOURARENA server running on http://localhost:${PORT}`);
});
