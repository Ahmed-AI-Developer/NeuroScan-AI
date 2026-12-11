import os
import numpy as np
from PIL import Image
from tensorflow.keras.models import load_model

MODEL_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "model",
    "brain_tumor_model.h5",
)

CLASSES = [
    "Glioma",
    "Meningioma",
    "No Tumor",
    "Pituitary",
]

model = load_model(MODEL_PATH)


def predict_tumor(img_path: str):
    with Image.open(img_path) as img:
        rgb_img = img.convert("RGB").resize((224, 224))

    img_array = np.asarray(rgb_img, dtype=np.float32) / 255.0
    img_array = np.expand_dims(img_array, axis=0)

    preds = model.predict(img_array, verbose=0)[0]
    predicted_idx = int(np.argmax(preds))
    predicted_class = CLASSES[predicted_idx]
    confidence = round(float(preds[predicted_idx]) * 100, 2)
    probabilities = {
        cls: round(float(prob) * 100, 2)
        for cls, prob in zip(CLASSES, preds)
    }

    return predicted_class, confidence, probabilities


# Backwards-compatible alias
predict_image = predict_tumor
