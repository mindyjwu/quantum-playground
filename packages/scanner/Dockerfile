# QSafe container image. It holds exactly the single-file release (release/qsafe.mjs, from `npm run bundle`), so the
# image and the download carry the same file with the same SHA-256. Build from packages/scanner:
#   npm run bundle -w packages/scanner && docker build -t qsafe packages/scanner
#
# Scan a repository with no network at all (nothing can leave the container):
#   docker run --rm --network none --user "$(id -u):$(id -g)" \
#     -v "$PWD:/scan:ro" -v "$PWD/qsafe-report:/out" qsafe scan /scan --out /out --sector bank
FROM node:22-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070

# git lets QSafe suggest owners from git blame. The repository is mounted from the host and owned by another user, so
# git must be told to trust it.
RUN apt-get update \
 && apt-get install -y --no-install-recommends git \
 && rm -rf /var/lib/apt/lists/* \
 && git config --system --add safe.directory '*'

COPY release/qsafe.mjs release/LICENSE release/NOTICE release/THIRD_PARTY_NOTICES.txt /opt/qsafe/

LABEL org.opencontainers.image.title="QSafe" \
      org.opencontainers.image.description="Finds quantum-vulnerable cryptography in code, configs, contracts and live servers, and plans the migration." \
      org.opencontainers.image.source="https://github.com/mindyjwu/quantum-playground" \
      org.opencontainers.image.licenses="Apache-2.0"

# Any user id works (see --user above); HOME must be writable for git.
ENV HOME=/tmp NODE_ENV=production
USER node
WORKDIR /scan
ENTRYPOINT ["node", "/opt/qsafe/qsafe.mjs"]
CMD ["--help"]
