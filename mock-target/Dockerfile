FROM node:20-alpine
WORKDIR /app
COPY package.json ./
COPY server.js ./
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=2s --retries=3 \
  CMD wget -q -O - http://localhost:8080/api/products >/dev/null || exit 1
CMD ["node", "server.js"]
