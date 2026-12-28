# Names the crop and disease (PlantVillage classes). Run in Google Colab with a GPU runtime.
import os, glob, json, subprocess
import numpy as np
import tensorflow as tf
from tensorflow.keras import layers

if not os.path.isdir("PlantVillage-Dataset"):
    subprocess.run(["git", "clone", "--depth", "1",
                    "https://github.com/spMohanty/PlantVillage-Dataset"], check=True)

root = "PlantVillage-Dataset/raw/color"
classes = sorted(d for d in os.listdir(root) if os.path.isdir(os.path.join(root, d)))
paths, labels = [], []
for i, c in enumerate(classes):
    for p in sorted(glob.glob(os.path.join(root, c, "*"))):
        if p.lower().endswith((".jpg", ".jpeg", ".png")):
            paths.append(p); labels.append(i)
assert paths, "No images found - check the dataset folder"

order = np.random.default_rng(42).permutation(len(paths))
a, b = int(.7 * len(order)), int(.85 * len(order))

def load(path, label):
    img = tf.io.decode_image(tf.io.read_file(path), channels=3, expand_animations=False)
    return tf.image.resize(img, (224, 224)), label

def make(idx, training=False):
    ds = tf.data.Dataset.from_tensor_slices(([paths[i] for i in idx], [labels[i] for i in idx]))
    if training:
        ds = ds.shuffle(len(idx))
    return ds.map(load, num_parallel_calls=tf.data.AUTOTUNE).batch(32).prefetch(tf.data.AUTOTUNE)

train, val, test = make(order[:a], True), make(order[a:b]), make(order[b:])

base = tf.keras.applications.MobileNetV2(input_shape=(224, 224, 3), include_top=False, weights="imagenet")
base.trainable = False
inp = layers.Input((224, 224, 3))
x = layers.RandomFlip("horizontal_and_vertical")(inp)
x = layers.RandomRotation(0.15)(x)
x = layers.RandomZoom(0.2)(x)
x = layers.RandomContrast(0.2)(x)
x = layers.Rescaling(1 / 127.5, offset=-1)(x)
x = base(x, training=False)
x = layers.GlobalAveragePooling2D()(x)
x = layers.Dropout(0.3)(x)
model = tf.keras.Model(inp, layers.Dense(len(classes), activation="softmax")(x))

model.compile(tf.keras.optimizers.Adam(1e-3), "sparse_categorical_crossentropy", metrics=["accuracy"])
model.fit(train, validation_data=val, epochs=8)

# Fine-tuning step 1: train the final MobileNetV2 layers with a low learning rate.
base.trainable = True
for layer in base.layers[:-40]:
    layer.trainable = False
for layer in base.layers:
    if isinstance(layer, layers.BatchNormalization):
        layer.trainable = False
model.compile(tf.keras.optimizers.Adam(1e-5), "sparse_categorical_crossentropy", metrics=["accuracy"])
model.fit(train, validation_data=val, epochs=5)

# Fine-tuning step 2: train all non-BatchNormalization backbone layers more gently.
for layer in base.layers:
    layer.trainable = not isinstance(layer, layers.BatchNormalization)
model.compile(tf.keras.optimizers.Adam(1e-6), "sparse_categorical_crossentropy", metrics=["accuracy"])
model.fit(train, validation_data=val, epochs=5)

pred = model.predict(test).argmax(axis=1)
true = np.array([labels[i] for i in order[b:]])
print(f"test accuracy {(pred == true).mean():.3f}")
for i, c in enumerate(classes):
    m = true == i
    if m.any():
        print(f"{c}: {(pred[m] == i).mean():.3f} of {m.sum()}")

model.save("disease_model.keras")
with open("class_names.json", "w") as f:
    json.dump(classes, f, indent=2)

from google.colab import files
files.download("disease_model.keras")
files.download("class_names.json")
