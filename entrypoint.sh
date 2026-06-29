#!/bin/sh

# Exit immediately if a command exits with a non-zero status
set -e

echo "Syncing database with Prisma..."
npx prisma db push --accept-data-loss

echo "Starting NestJS application..."
# This 'exec' ensures that npm becomes the main process (PID 1)
# which allows it to receive shutdown signals correctly.
exec "$@"
