#!/usr/bin/env bash
# Download and extract the UCI Diabetes 130-US Hospitals dataset (1999-2008).
# Run from the repo root: bash scripts/download_data.sh
set -euo pipefail

DEST_DIR="data/raw/diabetes_130_us_hospitals"
ZIP_URL="https://archive.ics.uci.edu/static/public/296/diabetes+130-us+hospitals+for+years+1999-2008.zip"
ZIP_FILE="$DEST_DIR/uci_diabetes.zip"

mkdir -p "$DEST_DIR"

if [ -f "$DEST_DIR/diabetic_data.csv" ]; then
  echo "diabetic_data.csv already exists — skipping download."
  exit 0
fi

echo "Downloading UCI dataset…"
curl -L "$ZIP_URL" -o "$ZIP_FILE"

echo "Extracting…"
unzip -o "$ZIP_FILE" -d "$DEST_DIR"

# The zip ships a nested zip inside; extract that too if present.
if [ -f "$DEST_DIR/dataset_diabetes.zip" ]; then
  unzip -o "$DEST_DIR/dataset_diabetes.zip" -d "$DEST_DIR"
fi
if [ -d "$DEST_DIR/dataset_diabetes" ]; then
  mv -f "$DEST_DIR/dataset_diabetes/"* "$DEST_DIR/" 2>/dev/null || true
  rmdir "$DEST_DIR/dataset_diabetes" 2>/dev/null || true
fi

rm -f "$DEST_DIR"/*.zip

if [ -f "$DEST_DIR/diabetic_data.csv" ]; then
  echo "Done. diabetic_data.csv ready at $DEST_DIR"
else
  echo "ERROR: diabetic_data.csv not found after extraction." >&2
  exit 1
fi
