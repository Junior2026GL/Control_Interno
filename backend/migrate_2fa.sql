-- Verificación en dos pasos (TOTP). Ejecutar UNA vez, ANTES de desplegar el código.

ALTER TABLE usuarios       ADD COLUMN sesion_version INT NOT NULL DEFAULT 0;
ALTER TABLE refresh_tokens ADD COLUMN sesion_version INT NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS usuario_2fa (
  usuario_id       INT          NOT NULL PRIMARY KEY,
  secreto_cifrado  VARCHAR(255) NULL,
  activo           TINYINT(1)   NOT NULL DEFAULT 0,
  ultimo_contador  BIGINT       NOT NULL DEFAULT 0,
  reto_hash        CHAR(64)     NULL,
  reto_expira_ms   BIGINT       NULL,
  activado_en      DATETIME     NULL,
  CONSTRAINT fk_2fa_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
  INDEX idx_2fa_reto (reto_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS usuario_2fa_respaldo (
  id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  usuario_id   INT      NOT NULL,
  codigo_hash  CHAR(64) NOT NULL,
  usado_en     DATETIME NULL,
  CONSTRAINT fk_2fa_resp_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
  UNIQUE KEY uq_2fa_codigo (usuario_id, codigo_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
