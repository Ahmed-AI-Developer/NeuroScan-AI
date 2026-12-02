# NeuroScan AI — Brain Tumor MRI Classification

A full-stack medical imaging application that classifies brain MRI scans across **4 categories** (**Glioma**, **Meningioma**, **No Tumor**, and **Pituitary**) using a transfer-learned **MobileNetV2** deep learning model served via a **FastAPI** backend and an interactive **React + Vite** frontend.

🌐 **Live Web App:** [neuro-scan-ai-liart.vercel.app](https://neuro-scan-ai-liart.vercel.app/)

---

## Architecture & Workflow

```
React + Vite Frontend (frontend/src/App.jsx)
   │  POST /predict (multipart/form-data MRI image)
   ▼
FastAPI Backend (backend/main.py)
   │  Saves uploaded image to uploads/ & calls predict_image()
   ▼
Inference Pipeline (backend/utils/predict.py)
   │  Resize (224x224) -> Normalize (/255.0) -> MobileNetV2 Keras Model
   ▼
Classification Output: Glioma | Meningioma | No Tumor | Pituitary
```

---

## Model & Training Pipeline

- **Backbone:** `MobileNetV2` (ImageNet-pretrained weights, `include_top=False`, input shape `224x224x3`)
- **Classification Head:** `GlobalAveragePooling2D` → `Dropout(0.3)` → `Dense(4, activation="softmax")`
- **Data Augmentation (`train_model.py`):** Rescaling (`1./255`), `validation_split=0.2`, `rotation_range=15`, `zoom_range=0.2`, `horizontal_flip=True`
- **Optimization & Callbacks:** `Adam` optimizer, `categorical_crossentropy` loss, `EarlyStopping(monitor="val_loss", patience=3, restore_best_weights=True)`, and `ModelCheckpoint` saving `backend/model/brain_tumor_model.h5`

---

## Tech Stack

- **Deep Learning:** TensorFlow / Keras (`MobileNetV2`), NumPy
- **Backend API:** FastAPI, Uvicorn, Python-Multipart
- **Frontend:** React 19, Vite 8, Axios

---

## Repository Structure

```text
NeuroScan-AI/
├── backend/
│   ├── main.py                      # FastAPI app (GET /, POST /predict)
│   ├── utils/
│   │   └── predict.py               # Image preprocessing & Keras model inference
│   ├── model/
│   │   └── brain_tumor_model.h5     # Trained MobileNetV2 Keras model
│   ├── uploads/                     # Temporary directory for uploaded MRI scans
│   └── requirements.txt             # Backend Python dependencies
├── frontend/
│   ├── src/                         # React + Vite application source (App.jsx)
│   ├── public/                      # Static assets
│   └── package.json                 # Frontend dependencies (react, axios, vite)
├── notebooks/
│   └── brain_tumor_training.ipynb   # Training & experimentation notebook
├── dataset/                         # MRI dataset directory
├── train_model.py                   # Standalone MobileNetV2 training script
└── requirements.txt                 # Root Python dependencies
```

---

## Local Setup & Run

### 1. Backend (FastAPI)

```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload
```

- Health check: `GET http://localhost:8000/` → `{"message": "NeuroScan AI Running"}`
- Prediction endpoint: `POST http://localhost:8000/predict` (form field: `file`)

### 2. Frontend (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

### 3. Model Training (Optional)

Ensure MRI training images are placed under `dataset/Training/`, then run:

```bash
python train_model.py
```

---

> *Disclaimer: NeuroScan AI is a research and portfolio demonstration tool and is not a certified medical diagnostic device.*
