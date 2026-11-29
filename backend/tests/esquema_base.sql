-- Tablas existentes que necesitan las pruebas (antes de migrate_2fa.sql).

CREATE TABLE usuarios (
  id                    INT AUTO_INCREMENT PRIMARY KEY,
  nombre                VARCHAR(100) NOT NULL,
  username              VARCHAR(50)  NOT NULL UNIQUE,
  email                 VARCHAR(150) NOT NULL UNIQUE,
  password              VARCHAR(255) NOT NULL,
  rol                   ENUM('SUPER_ADMIN','ADMIN','ASISTENTE') NOT NULL DEFAULT 'ASISTENTE',
  activo                TINYINT(1)   NOT NULL DEFAULT 1,
  cargo                 VARCHAR(100) NULL,
  dependencia           VARCHAR(100) NULL,
  telefono              VARCHAR(30)  NULL,
  login_intentos        INT          NOT NULL DEFAULT 0,
  login_bloqueado_hasta DATETIME     NULL
) ENGINE=InnoDB;

CREATE TABLE refresh_tokens (
  id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT          NOT NULL,
  token      VARCHAR(512) NOT NULL UNIQUE,
  expires_at DATETIME     NOT NULL,
  created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked    TINYINT(1)   NOT NULL DEFAULT 0,
  ip         VARCHAR(45)  NULL,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE auditoria (
  id             BIGINT AUTO_INCREMENT PRIMARY KEY,
  usuario_id     INT          NULL,
  usuario_nombre VARCHAR(100) NULL,
  accion         VARCHAR(50)  NOT NULL,
  modulo         VARCHAR(50)  NULL,
  detalle        TEXT         NULL,
  ip             VARCHAR(45)  NOT NULL,
  pais           VARCHAR(5)   NULL,
  ciudad         VARCHAR(100) NULL,
  metodo         VARCHAR(10)  NULL,
  ruta           VARCHAR(255) NULL,
  resultado      ENUM('EXITO','FALLO','BLOQUEADO') NOT NULL DEFAULT 'EXITO',
  creado_en      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE ip_whitelist (
  id     INT AUTO_INCREMENT PRIMARY KEY,
  ip     VARCHAR(50) NOT NULL,
  activo TINYINT(1)  NOT NULL DEFAULT 1
) ENGINE=InnoDB;

CREATE TABLE modulos (
  id     INT AUTO_INCREMENT PRIMARY KEY,
  clave  VARCHAR(60)  NOT NULL,
  nombre VARCHAR(100) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE usuario_modulos (
  usuario_id INT NOT NULL,
  modulo_id  INT NOT NULL,
  PRIMARY KEY (usuario_id, modulo_id)
) ENGINE=InnoDB;
