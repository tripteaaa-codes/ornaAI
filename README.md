# OrnaAI

### Every jewel. A masterpiece.

OrnaAI is an AI-powered jewellery photography platform designed to transform ordinary jewellery product images into premium, studio-quality visuals.

The platform aims to help jewellery brands, independent designers and online sellers create professional product photography using generative AI.

## Features

- Premium jewellery photography interface
- Jewellery image upload
- Drag-and-drop image uploading
- Image preview
- Jewellery category selection
- Model and background customization
- Backend image upload API
- AI image generation integration in development

## Tech Stack

**Frontend**
- React.js
- Vite
- JavaScript
- CSS

**Backend**
- Node.js
- Express.js
- Multer

**AI Integration**
- Cloudflare Workers AI (integration in progress)

## Project Structure

```text
OrnaAI/
├── backend/
│   ├── uploads/
│   ├── server.js
│   └── package.json
│
├── src/
│   ├── components/
│   ├── pages/
│   ├── App.jsx
│   ├── App.css
│   └── index.css
│
├── .gitignore
├── package.json
└── README.md
```

## Getting Started

### 1. Clone the repository

```bash
git clone YOUR_REPOSITORY_URL
```

### 2. Install frontend dependencies

```bash
npm install
```

### 3. Start the frontend

```bash
npm run dev
```

### 4. Install backend dependencies

```bash
cd backend
npm install
```

### 5. Configure environment variables

Create a `.env` file inside the backend folder:

```env
PORT=5000
CLOUDFLARE_ACCOUNT_ID=your_account_id
CLOUDFLARE_API_TOKEN=your_api_token
```

### 6. Start the backend

```bash
npm run dev
```

## Project Status

Currently under development.

The frontend interface and image upload functionality are implemented. AI-powered jewellery image generation is planned as the next development milestone.

## Developer

**Tripti**

GitHub: [tripteaaa-codes](https://github.com/tripteaaa-codes)

---

*OrnaAI — Bringing jewellery photography into the AI era.*
