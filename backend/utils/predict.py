import os
import numpy as np
from tensorflow.keras.models import load_model
from tensorflow.keras.preprocessing import image

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

MODEL_PATH = os.path.join(
    BASE_DIR,
    "model",
    "brain_tumor_model.h5"
)

model = load_model(MODEL_PATH)

classes = [
    "Glioma",
    "Meningioma",
    "No Tumor",
    "Pituitary"
]

def predict_image(img_path):

    img = image.load_img(
        img_path,
        target_size=(224, 224)
    )

    img_array = image.img_to_array(img)

    img_array = img_array / 255.0

    img_array = np.expand_dims(
        img_array,
        axis=0
    )

    prediction = model.predict(img_array)

    predicted_class = classes[np.argmax(prediction)]

    confidence = float(np.max(prediction) * 100)

    return predicted_class, confidence