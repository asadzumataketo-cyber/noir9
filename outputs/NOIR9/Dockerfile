FROM node:24-alpine
WORKDIR /app
COPY Lobby.html NOIR.html Lounge.html Season.html Ticket.html privacy.html support.html club.glb venue.glb noir-club.glb noir-dealer.glb noir-guests.glb noir-hero.glb server.cjs manifest.webmanifest sw.js icon-180.png icon-192.png icon-512.png ./
COPY audio ./audio
COPY art ./art
COPY regalia ./regalia
COPY avatars ./avatars
COPY assets ./assets
USER node
ENV PORT=8790
EXPOSE 8790
CMD ["node","server.cjs"]
