# AgroSense AI

AgroSense AI is a plant leaf classification and field monitoring app. It runs a local image model for disease predictions, records detections in local History, and shows weather-based field conditions. Account sign-in is available when MySQL is configured.

## Features

- **Detect:** classify one current leaf photo and optionally compare it with a previous photo.
- **Field monitor:** search for a place or use browser location to view current conditions, charts, and Insights.
- **History:** review and clear recent local detections.
- **Accounts:** sign up and sign in through the Flask API when MySQL is available.
- **Light and dark themes.**

## Screenshots

Screenshots show screens that are currently in the app.

| Screen | Preview |
|---|---|
| Detect | ![Detect screen](docs/screenshots/detect.png) |
| Field monitor | ![Field monitor screen](docs/screenshots/field-monitor.png) |
| History | ![History screen](docs/screenshots/history.png) |
| Login | ![Login screen](docs/screenshots/login.png) |

## Tech stack

- Frontend: React, TypeScript, Vite, Tailwind CSS, shadcn/ui, Recharts.
- Backend: Python, Flask, Flask-CORS.
- Classification: TensorFlow/Keras and a local `.keras` model.
- Storage: SQLite for History and field snapshots; MySQL for account authentication.
- Field data: Open-Meteo forecast and geocoding through Nominatim.

## Model, training, and results

Detect loads `backend/disease_model.keras` and maps its 38 softmax outputs with `backend/class_names.json`. The supplied class order is alphabetical, matching the training script. Each image is decoded as RGB, resized to 224 × 224, and passed as pixel values from 0 to 255; the model contains its own rescaling layer. The app shows the top class, crop, confidence, and **Not sure** below 70% confidence. For two photos, it compares the predicted crop, disease, and confidence. It does not estimate severity.

The training script, `backend/train_disease_model.py`, uses an ImageNet MobileNetV2 backbone, data augmentation, and a sorted 70/15/15 PlantVillage split. It includes a classifier-head stage followed by two low-learning-rate fine-tuning stages. Those fine-tuning stages were added to the script but were not run to produce the supplied replacement model.

The final model file has SHA-256 prefix `63c81898ff`. The supplied evaluation reports **95.9% overall accuracy on all 8,146 PlantVillage test images**. The table lists the reported class test accuracy and number of test images. These supplied evaluation results were not independently recalculated in this review. The model has not been verified on field photos.

### Supported crops and diseases

| Crop | Disease or condition | Test accuracy | Test images |
|---|---|---:|---:|
| Apple | Apple scab | 97.7% | 88 |
| Apple | Black rot | 98.9% | 94 |
| Apple | Cedar apple rust | 97.8% | 46 |
| Apple | Healthy | 98.8% | 254 |
| Blueberry | Healthy | 99.6% | 224 |
| Cherry (including sour) | Powdery mildew | 98.1% | 157 |
| Cherry (including sour) | Healthy | 99.3% | 138 |
| Corn (maize) | Cercospora leaf spot / gray leaf spot | 88.9% | 81 |
| Corn (maize) | Common rust | 100.0% | 181 |
| Corn (maize) | Northern leaf blight | 86.4% | 140 |
| Corn (maize) | Healthy | 100.0% | 152 |
| Grape | Black rot | 98.8% | 168 |
| Grape | Esca (Black Measles) | 96.9% | 194 |
| Grape | Leaf blight (Isariopsis Leaf Spot) | 99.4% | 180 |
| Grape | Healthy | 100.0% | 68 |
| Orange | Huanglongbing (Citrus greening) | 98.9% | 839 |
| Peach | Bacterial spot | 99.4% | 327 |
| Peach | Healthy | 93.1% | 58 |
| Pepper, bell | Bacterial spot | 96.7% | 150 |
| Pepper, bell | Healthy | 99.5% | 209 |
| Potato | Early blight | 98.1% | 160 |
| Potato | Late blight | 98.6% | 142 |
| Potato | Healthy | 84.6% | 26 |
| Raspberry | Healthy | 100.0% | 48 |
| Soybean | Healthy | 99.6% | 765 |
| Squash | Powdery mildew | 100.0% | 260 |
| Strawberry | Leaf scorch | 99.4% | 178 |
| Strawberry | Healthy | 98.4% | 63 |
| Tomato | Bacterial spot | 99.1% | 317 |
| Tomato | Early blight | 59.9% | 172 |
| Tomato | Late blight | 88.1% | 303 |
| Tomato | Leaf mold | 92.4% | 145 |
| Tomato | Septoria leaf spot | 85.7% | 279 |
| Tomato | Spider mites (two-spotted spider mite) | 83.1% | 242 |
| Tomato | Target spot | 95.2% | 227 |
| Tomato | Tomato yellow leaf curl virus | 97.0% | 803 |
| Tomato | Tomato mosaic virus | 78.0% | 50 |
| Tomato | Healthy | 100.0% | 218 |

Smoke tests rerun through the local `/predict` API with the two saved sample photos: the healthy tomato photo returned **Tomato / healthy, 100.0%**; the diseased tomato photo returned **Grape / Leaf blight (Isariopsis Leaf Spot), 48.4%**, with the UI's **Not sure** indicator. The second sample was misclassified. These two photos are smoke checks, not the PlantVillage test set or evidence of field-photo performance.

## Setup on Windows

Requirements: Python 3.13, Node.js 18 or later, and the model files in `backend/`.

1. Create and install the backend environment:

   ```powershell
   cd backend
   py -3.13 -m venv .venv
   .venv\Scripts\Activate.ps1
   python -m pip install -r requirements.txt
   python app.py
   ```

   Flask listens on `http://127.0.0.1:5000`. SQLite tables are initialized when the app starts.

2. In a second terminal, start the frontend from the repository root:

   ```powershell
   npm ci
   npm run dev
   ```

   Open the local URL printed by Vite. The frontend uses port 5000 on the same host for API requests by default. Set `VITE_API_BASE` in a root `.env.local` only if the API uses a different address.

3. To enable sign-up and login, copy `backend/.env.example` to `backend/.env`, set the MySQL connection values, and make sure the MySQL server is running. Detection and History use SQLite and do not need MySQL.

Field monitor weather and place search require an internet connection. Browser location requires location permission and a secure context; `localhost` qualifies.

## Project structure

```text
backend/
  app.py                         Flask routes, authentication, weather, History
  class_names.json               Class labels for the disease model
  disease_model.keras            Local 38-class classifier
  services/disease_model_service.py
  tests/                         Backend tests
  train_disease_model.py         Training and fine-tuning script
src/
  pages/                         Detect, Field monitor, History, login, and other screens
  hooks/                         API, authentication, and theme state
  components/                    Shared layout and UI components
docs/screenshots/                Current app screenshots used above
```

## Limitations

- Predictions come from the supplied PlantVillage-trained classifier; performance on field photos has not been verified.
- A confident output can still be wrong. The confidence value is not a measure of disease severity.
- History stores the predicted crop/disease label, confidence, and timestamp. Uploaded leaf images are not retained.
- Field monitor values are estimates based on weather data and heuristics. Estimated NDVI is not a satellite measurement, and soil moisture may use a proxy when the weather source omits it.
- Sign-up and login require a reachable MySQL server. Local detection and History do not.
- Weather and geocoding features depend on external services and an internet connection.
