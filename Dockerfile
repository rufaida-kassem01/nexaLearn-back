FROM node:20-alpine

WORKDIR /nexa-learn

COPY package*.json ./

RUN npm install

COPY . .

# Explicitly re-copy prisma to avoid dockerignore zero-byte interference
COPY prisma ./prisma/

# Generate the prisma client
RUN npx prisma generate

RUN npm run build

EXPOSE 3000

COPY entrypoint.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/entrypoint.sh

ENTRYPOINT ["entrypoint.sh"]
CMD ["npm", "run", "start:dev"]
