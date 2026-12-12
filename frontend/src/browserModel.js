// In-browser inference engine for NeuroScan AI.
// Runs the same trained MobileNetV2 weights as backend/model/brain_tumor_model.h5 (converted to
// TensorFlow.js format in public/model/) so the deployed site works without any Python server.

export const CLASSES = ["Glioma", "Meningioma", "No Tumor", "Pituitary"];
const MODEL_URL = `${import.meta.env.BASE_URL}model/model.json`;
const INPUT_SIZE = 224;

let tfPromise = null;
let modelPromise = null;

function loadTf() {
  if (!tfPromise) {
    tfPromise = import("@tensorflow/tfjs").then(async (tf) => {
      try {
        await tf.setBackend("webgl");
      } catch {
        await tf.setBackend("cpu");
      }
      await tf.ready();
      return tf;
    });
  }
  return tfPromise;
}

export function loadBrowserModel() {
  if (!modelPromise) {
    modelPromise = (async () => {
      const tf = await loadTf();
      const model = await tf.loadLayersModel(MODEL_URL);
      // Warm-up pass so the first real prediction is fast.
      tf.tidy(() => model.predict(tf.zeros([1, INPUT_SIZE, INPUT_SIZE, 3])));
      return { tf, model, backend: tf.getBackend() };
    })().catch((err) => {
      modelPromise = null;
      throw err;
    });
  }
  return modelPromise;
}

function fileToImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read this image. Please upload a JPG, PNG, or WEBP MRI scan."));
    };
    img.src = url;
  });
}

// Mirrors backend/utils/predict.py: RGB -> resize 224x224 -> /255.0 -> softmax over 4 classes.
export async function predictInBrowser(file) {
  const { tf, model } = await loadBrowserModel();
  const img = await fileToImage(file);

  const canvas = document.createElement("canvas");
  canvas.width = INPUT_SIZE;
  canvas.height = INPUT_SIZE;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, INPUT_SIZE, INPUT_SIZE);

  const probs = tf.tidy(() => {
    const input = tf.browser.fromPixels(canvas, 3).toFloat().div(255).expandDims(0);
    return model.predict(input).dataSync();
  });

  const values = Array.from(probs);
  const best = values.indexOf(Math.max(...values));
  const probabilities = Object.fromEntries(CLASSES.map((c, i) => [c, Math.round(values[i] * 10000) / 100]));
  return {
    prediction: CLASSES[best],
    confidence: Math.round(values[best] * 10000) / 100,
    probabilities,
  };
}
