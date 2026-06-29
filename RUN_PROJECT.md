# 🚀 NexaLearn — Project Run Guide

Welcome to the NexaLearn backend setup guide.

This project runs using Docker and includes:

- PostgreSQL database
- Redis cache
- NestJS API with 2 replicas
- NGINX reverse proxy and load balancer

---

# 📋 Prerequisites

Before running the project, make sure your machine has the following installed.

## 1. Docker Desktop

Install Docker Desktop from:

- [https://www.docker.com/products/docker-desktop](https://www.docker.com/products/docker-desktop)

After installation, verify that Docker and Docker Compose are working:

```bash
docker -v
docker compose version
```

## 2. Optional Tools

These are not required, but highly recommended:

- Node.js v20+
- Git
- DBeaver / pgAdmin / TablePlus

---

# 📦 Project Setup

## 1. Clone the Repository

```bash
git clone https://github.com/CMP26/nexaLearn-back.git
cd nexaLearn-back
```

## 2. Create Environment File

Copy the example environment file:

```bash
cp .env.example .env
```

You can update the values inside `.env` if needed.

---

# 🐳 Run with Docker

## Start the Full Application

Build and start all services:

```bash
docker compose up --build
```

This command starts:

- 🐘 PostgreSQL
- 🔴 Redis
- ⚙️ NestJS API (2 replicas)
- 🌐 NGINX reverse proxy

---

## Check Running Containers

Use the following command:

```bash
docker ps
```

You should see containers similar to:

```text
nexa-postgres
nexa-redis
nexa-nginx
<api-container-1>
<api-container-2>
<api-container-3>
```

---

# 🌍 Access the Application

Once the containers are running, open:

## Swagger API Documentation

```text
http://localhost/api/docs
```

This gives you access to all available API endpoints.

---

# 🗄️ Database Access

If you want to inspect the database manually, use the following connection details:

```text
Host: localhost
Port: 5432
Database: identity_db
Username: postgres
Password: postgres
```

Recommended tools:

- DBeaver
- pgAdmin
- TablePlus

---

# 🧹 Stop the Project

To stop all running containers:

```bash
docker compose down
```

To stop and remove all volumes and saved database/cache data:

```bash
docker compose down -v
```

---

# ⚠️ Common Issues

## Port Already in Use

If PostgreSQL or NGINX ports are already occupied:

```bash
sudo lsof -i :5432
sudo lsof -i :80
```

Then stop the conflicting service or process.

---

## Prisma Errors

If Prisma client generation fails inside the API container:

```bash
docker exec -it <api-container-name> npx prisma generate
```

You can also run migrations manually if needed:

```bash
docker exec -it <api-container-name> npx prisma migrate deploy
```

---

## Rebuild Everything Cleanly

If something is broken or containers are stuck:

```bash
docker compose down -v
docker compose up --build
```

---

# 🧠 Architecture Overview

```text
NGINX
   ↓
NestJS API (2 replicas)
   ↓
PostgreSQL + Redis
```

### Service Responsibilities

- **NGINX** → Reverse proxy, load balancing, rate limiting
- **NestJS API** → Authentication, business logic, REST endpoints
- **PostgreSQL** → Main relational database
- **Redis** → Cache, sessions, throttling support
- **Prisma** → ORM and database access layer

---

# 📁 Main Services Defined in Docker Compose

The project includes the following Docker services:

- `postgres`
- `redis`
- `api`
- `nginx`

These services are connected through a shared Docker bridge network and use persistent volumes for database and Redis storage. fileciteturn0file2

---

# ✅ Quick Start Summary

```bash
git clone https://github.com/CMP26/nexaLearn-back.git
cd nexaLearn-back
cp .env.example .env
docker compose up --build
```

Then open:

```text
http://localhost/api/docs
```

