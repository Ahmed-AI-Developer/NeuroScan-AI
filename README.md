# NeuroScan AI — Brain Tumor MRI Classification

🌐 **Live Web App:** [neuro-scan-ai-kappa.vercel.app](https://neuro-scan-ai-kappa.vercel.app/)

A full-stack medical imaging web application that classifies brain MRI scans across **4 categories** (**Glioma**, **Meningioma**, **No Tumor**, and **Pituitary**) using a transfer-learned **MobileNetV2** model. The deployed React + Vite frontend runs the trained MobileNetV2 weights directly in the browser via **TensorFlow.js** (zero backend required, plus 4 one-click sample MRI scans), with optional **FastAPI** server-side inference.

---

## Architecture & Workflow

```text
React + Vite Frontend (frontend/src/App.jsx)
   ├── Default: In-Browser TensorFlow.js (frontend/src/browserModel.js)
   │      RGB -> Resize (224x224) -> Normalize (/255.0) -> MobileNetV2 (frontend/public/model/)
   └── Optional: FastAPI Backend (backend/main.py)
          GET /health -> Live backend status check
          POST /predict -> multipart/form-data MRI image -> backend/utils/predict.py
   ▼
Output: { prediction, confidence, probabilities } across 4 classes
```

---

## Model & Evaluation Metrics

- **Backbone:** `MobileNetV2` (`weights="imagenet"`, `include_top=False`, input shape `224x224x3`)
- **Classification Head:** `GlobalAveragePooling2D` → `Dropout(0.3)` → `Dense(4, activation="softmax")`
- **Training Pipeline (`train_model.py`):** Separate augmented `train_datagen` (`rotation_range=15`, `zoom_range=0.2`, `horizontal_flip=True`) and unaugmented `val_datagen` (`rescale=1./255`, `validation_split=0.2`), `Adam` optimizer, `categorical_crossentropy` loss, `EarlyStopping`, and `ModelCheckpoint`
- **Evaluation Benchmark (1,600 MRI scans):**
  - **Accuracy:** `82.1%`
  - **Macro F1:** `0.82`

---

## Repository Structure

```text
NeuroScan-AI/
├── backend/
│   ├── main.py                      # FastAPI app (GET /, GET /health, POST /predict)
│   ├── utils/
│   │   └── predict.py               # Path-safe model loading, RGB resize (224x224), probabilities
│   ├── model/
│   │   └── brain_tumor_model.h5     # Trained MobileNetV2 Keras model
│   ├── uploads/
│   │   └── .gitkeep                 # Runtime temp upload directory (files deleted after inference)
│   ├── Dockerfile                   # Container config for FastAPI + Uvicorn
│   └── requirements.txt             # Clean cross-platform backend Python dependencies
├── frontend/
│   ├── src/
│   │   ├── App.jsx                  # React UI with configurable API URL, live status, probability bars
│   │   ├── App.css                  # Theme styles & responsive mobile breakpoints (@media <= 768px)
│   │   └── main.jsx                 # React entrypoint
│   ├── index.html                   # Page title & root mount
│   ├── vercel.json                  # SPA rewrite rules (when deploying frontend/ directly)
│   ├── vite.config.js               # Vite configuration
│   └── package.json                 # Frontend dependencies (react, axios, vite)
├── notebooks/
│   └── brain_tumor_training.ipynb   # Training & experimentation notebook
├── dataset/                         # MRI dataset directory
├── render.yaml                      # Render Web Service blueprint targeting rootDir: backend
├── vercel.json                      # Root Vercel config building frontend/ -> frontend/dist
├── train_model.py                   # Standalone MobileNetV2 training script
├── requirements.txt                 # Cross-platform core + training dependencies
└── README.md
```

---

## Local Setup & Run

### 1. Backend (FastAPI)

```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

- `GET http://localhost:8000/` → `{"message": "NeuroScan AI Running"}`
- `GET http://localhost:8000/health` → `{"status": "ok", "model_loaded": true, "classes": ["Glioma", "Meningioma", "No Tumor", "Pituitary"]}`
- `POST http://localhost:8000/predict` → multipart form field `file` (`.jpg`, `.jpeg`, `.png`, `.webp`)

### 2. Frontend (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

#### Configuring an Optional Backend API URL (`VITE_API_URL`)

On deployed origins, the app runs the trained MobileNetV2 model in-browser with TensorFlow.js by default. To optionally route inference to a FastAPI server:

- **Build-time env var:** Create `frontend/.env` (or set in Vercel Environment Variables):
  ```env
  VITE_API_URL=https://your-backend.onrender.com
  ```
- **Runtime UI setting:** Click **⚙ FastAPI** in the top-right header of the web app to enter and save a custom backend URL (persisted in `localStorage`).

### 3. Model Training (Optional)

Place training scans under `dataset/Training/` and run from the repository root:

```bash
pip install -r requirements.txt
python train_model.py
```

---

## Deployment

### Backend on Render (`backend/`)

1. Push this repository to GitHub and create a new **Web Service** or **Blueprint** on Render.
2. Render automatically detects `render.yaml` at the repo root (`rootDir: backend`, `PYTHON_VERSION: 3.11.0`):
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn main:app --host 0.0.0.0 --port $PORT`
3. Alternatively, deploy using `backend/Dockerfile`.

### Frontend on Vercel (`frontend/` or root `vercel.json`)

- **Option A — Root deployment:** Import the repository root in Vercel; root `vercel.json` builds `frontend/` (`cd frontend && npm install && npm run build`) and serves `frontend/dist` with SPA rewrites.
- **Option B — Subdirectory deployment:** Set **Root Directory** to `frontend` in Vercel; `frontend/vercel.json` handles SPA rewrites automatically.
- Set the `VITE_API_URL` environment variable in Vercel to your Render backend URL (e.g. `https://neuroscan-ai-backend.onrender.com`).

---

> *Disclaimer: NeuroScan AI is a research and educational demonstration tool and is not a certified medical diagnostic device.*
