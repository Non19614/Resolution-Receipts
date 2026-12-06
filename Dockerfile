# Always-on keeper image (built and deployed on Railway via railway.json).
# Secrets are NEVER baked into the image — pass RT_KEEPER_KEY_JSON (or mount RT_WALLET) and RT_RPC_URL as host secrets.
FROM node:20-slim
WORKDIR /app
COPY package.json package-lock.json tsconfig.json ./
RUN npm ci
COPY src ./src
COPY config ./config
COPY data/priors-v2.json ./data/priors-v2.json
COPY deploy ./deploy
RUN chmod +x ./deploy/run-keeper.sh
ENV RT_RPC_URL=https://api.devnet.solana.com
ENV RT_RPC_FALLBACK=https://api.devnet.solana.com
ENV KEEPER_LOG=/tmp/keeper.jsonl
CMD ["./deploy/run-keeper.sh"]
