# NOT BUILT OR RUN by the author (no Docker on the machine this was written on). Treat as a starting point.
# The keeper's key is NOT in the image: mount it as a file and point RT_WALLET at it, for example
#   docker run -v /etc/resolution-trust/keeper.json:/run/secrets/keeper.json:ro -e RT_WALLET=/run/secrets/keeper.json <image>
FROM node:20-slim
WORKDIR /app
COPY package.json package-lock.json tsconfig.json ./
RUN npm ci
COPY src ./src
COPY config ./config
COPY data/priors-v2.json ./data/priors-v2.json
COPY deploy ./deploy
ENV RT_RPC_URL=https://api.devnet.solana.com
CMD ["./deploy/run-keeper.sh"]
