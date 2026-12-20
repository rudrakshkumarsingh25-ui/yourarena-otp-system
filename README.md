
# YOURARENA OTP System

A reusable email OTP verification backend built with Node.js, Express, and Nodemailer using Gmail SMTP.

## Features

- Secure 6-digit OTP generation.
- Email OTP delivery through Gmail SMTP.
- OTP expiration after 7 minutes and 30 seconds.
- Maximum 3 incorrect verification attempts.
- Maximum 3 OTP requests per email per hour.
- 60-second resend cooldown.
- Hashed OTP storage using HMAC-SHA256.
- Verification tokens with limited validity.
- Basic API rate limiting.

## Requirements

- Node.js
- A Gmail account
- Gmail App Password with 2-Step Verification enabled.

## Installation

Clone the repository:

```bash
git clone https://github.com/YOUR_GITHUB_USERNAME/yourarena-otp-system.git
```

Open the project folder:

```bash
cd yourarena-otp-system
```

Install dependencies:

```bash
npm install
```

Create your environment file:

```bash
cp .env.example .env
```

On Windows, you can also manually copy `.env.example` and rename the copy to `.env`.

## Environment Configuration

Edit your `.env` file:

```env
PORT=3000
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=your-email@gmail.com
SMTP_APP_PASSWORD=your-gmail-app-password
OTP_SECRET=your-long-random-secret
```

Never publish your `.env` file or share your Gmail App Password.

## Start the Server

```bash
npm start
```

The server runs at:

`http://localhost:3000`

## API Endpoints

### 1. Send OTP

`POST /api/send-otp`

Request:

```json
{
  "email": "user@example.com"
}
```

### 2. Verify OTP

`POST /api/verify-otp`

Request:

```json
{
  "email": "user@example.com",
  "otp": "123456"
}
```

A successful response returns a temporary verification token.

### 3. Check Email Verification Proof

`POST /api/check-email-proof`

Request:

```json
{
  "verificationToken": "YOUR_VERIFICATION_TOKEN"
}
```

## Important Security Notes

- Keep `.env` private.
- Never commit Gmail App Passwords or OTP secrets.
- Use HTTPS when deploying publicly.
- Configure CORS for your own frontend domain.
- The current implementation uses in-memory storage. OTP records and verification tokens are lost when the server restarts.
- Additional production hardening and persistent storage are required before using this system for real users.

## License

This project is licensed under the MIT License.
