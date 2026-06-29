#!/bin/bash

# Exit on first error
set -e

echo "🚀 Starting LEXDOCX CLM Production Setup..."

# a) Copy environment template if not present
if [ ! -f .env ]; then
  echo "📄 Copying .env.example to .env..."
  cp .env.example .env
  echo "⚠️  Please configure your GEMINI_API_KEY and SMTP credentials in the .env file before running."
fi

# b) Build docker containers
echo "🛠️  Building docker-compose services..."
docker-compose build

# c) Spin up database in detached mode
echo "🐘 Launching PostgreSQL database container..."
docker-compose up -d db
echo "⏳ Waiting for database to initialize (5s)..."
sleep 5

# d) Apply Alembic database migrations
echo "⚙️  Running database schema migrations via Alembic..."
docker-compose run backend alembic upgrade head

# e) Seed default Admin user credentials
echo "🌱 Seeding administrative user accounts..."
docker-compose run backend python -c "from scripts.seed import seed_admin; seed_admin()"

# f) Spin up all remaining services
echo "⚡ Starting all services (backend, frontend, worker, redis)..."
docker-compose up -d

# g) Echo application coordinates
echo "=========================================================="
echo "🎉 LEXDOCX CLM successfully running!"
echo "--------------------------------------------------------=="
echo "  Firm Dashboard:  http://localhost:5173/firm/draft"
echo "  API Docs:        http://localhost:8000/docs"
echo "  Client Portal:   http://localhost:5173/client/sign/<token>"
echo "=========================================================="
