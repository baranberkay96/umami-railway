# Umami for Railway: the official image plus a boot step that replaces the seeded
# admin/umami password before the server starts.
#
# Pinned by tag and digest. To upgrade, change both to a newer release:
# https://github.com/umami-software/umami/pkgs/container/umami
FROM ghcr.io/umami-software/umami:3.5.0@sha256:b64f40400d77bcadd39cf5c62a1e368c99524ca442024f96e1133355a19a5dbc

USER root

# bcryptjs (BSD-3-Clause), the library Umami hashes passwords with. Umami bundles it into
# its server build, so the boot step gets its own copy: the npm release tarball, checked
# against the registry's sha512 integrity.
ARG BCRYPTJS_VERSION=3.0.3
ARG BCRYPTJS_SHA512=1a5179c0f5a749afd7e4b28cd68d30cf4b2e5c820dcf588744bbd34beb0bca2ed73db7b9c9c9982370e566a546659b43825e0399ab0583b80e0772586e9855e6
RUN set -eux; \
    curl --retry 5 --retry-all-errors -fsSL -o /tmp/bcryptjs.tgz \
      "https://registry.npmjs.org/bcryptjs/-/bcryptjs-${BCRYPTJS_VERSION}.tgz"; \
    echo "${BCRYPTJS_SHA512}  /tmp/bcryptjs.tgz" | sha512sum -c -; \
    mkdir -p /opt/railway/bcryptjs; \
    tar -xzf /tmp/bcryptjs.tgz -C /opt/railway/bcryptjs --strip-components=1; \
    chmod -R a+rX /opt/railway; \
    rm /tmp/bcryptjs.tgz

COPY --chmod=755 railway-umami.sh /usr/local/bin/railway-umami
# /app/scripts exists in the image, so the helper sits next to check-db.js and resolves
# Umami's Prisma client the same way.
COPY --chmod=644 railway-admin.mjs /app/scripts/railway-admin.mjs

# Fail the build early if bcryptjs, the Prisma client or the password rules break.
RUN node /app/scripts/railway-admin.mjs --self-test

USER nextjs

CMD ["/usr/local/bin/railway-umami"]
