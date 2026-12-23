FROM node:24-alpine
WORKDIR /app
COPY Lobby.html NOIR.html club.glb server.cjs manifest.webmanifest sw.js icon-180.png icon-192.png icon-512.png ./
COPY audio ./audio
USER node
ENV PORT=8790
EXPOSE 8790
CMD ["node","server.cjs"]
