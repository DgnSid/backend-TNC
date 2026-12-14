# TechNova Challenge — First backend (2025 edition)

Express + MongoDB backend used for the 2025 edition of the **TechNova Challenge**. The current website ([DgnSid/TNCNEW](https://github.com/DgnSid/TNCNEW)) has since moved to Supabase.

## Features

- **Team registration** with two members, ID documents and validation forms uploaded to Cloudinary; passwords hashed with bcrypt
- **JWT login** for teams
- **Project submission** (title, summary, plan, budget, presentation file) and **media submission** (project sheet + video), stored on Cloudinary
- **Password reset** by email with a one-hour token
- **Final selection**: registration and login of the finalist pairs (`serveur.js`, the entry point used in production)

## Stack

Node.js, Express, MongoDB (Mongoose), Cloudinary, Multer, bcrypt, JSON Web Tokens, Nodemailer

## Run locally

```bash
npm install
# .env: MONGODB_URI, JWT_SECRET, CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY,
#       CLOUDINARY_API_SECRET, MAIL_USER, MAIL_APP_PASSWORD
npm start
```

## Author

**Sid DEGUENON**, full stack developer and member of the TechNova Challenge organizing team — [GitHub](https://github.com/DgnSid) · [LinkedIn](https://linkedin.com/in/sid-deguenon368561313)
