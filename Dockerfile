FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src src
COPY public public
COPY plugins plugins
RUN mkdir data && chown node data
USER node
ENV HOST=0.0.0.0
EXPOSE 8790
CMD ["node", "src/main.ts"]
