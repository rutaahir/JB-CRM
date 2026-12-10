#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/var/www/JB-CRM"

cd "$APP_DIR"
git pull origin main

# Backend update
cd "$APP_DIR/backend"
source venv/bin/activate
pip install -r requirements.txt
python manage.py migrate --noinput
python manage.py collectstatic --noinput

# Frontend build
cd "$APP_DIR/frontend"
npm ci
npm run build

# Restart Gunicorn & reload Nginx
sudo systemctl restart gunicorn-jalaramcrm
sudo nginx -t && sudo systemctl reload nginx

echo "JB-CRM /crm deployment updated successfully."
