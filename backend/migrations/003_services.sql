-- Services: the bodies that respond to accidents (police, ambulance, fire and
-- rescue, road works, insurance…). Each has its own queue of reports, and
-- service staff belong to one service. Admins keep the list; a service is
-- never removed while reports used it, only deactivated or soft deleted.
-- `kind` says what a service does, so reports can be routed by what happened
-- (someone hurt → every active medical service; a fire → fire services).
CREATE TABLE services (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  kind VARCHAR(20) NOT NULL DEFAULT 'other',
  description VARCHAR(255) NULL,
  -- the number reporters and staff can call; shown on the report
  phone VARCHAR(20) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_services_name (name),
  KEY idx_services_kind (kind, is_active, deleted_at),
  CONSTRAINT chk_services_kind CHECK (kind IN ('police', 'medical', 'fire', 'roads', 'insurance', 'other'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Service staff (agents) belong to one service; admins and reporters to none
ALTER TABLE users
  ADD COLUMN service_id BIGINT UNSIGNED NULL AFTER status,
  ADD KEY idx_users_service (service_id),
  ADD CONSTRAINT fk_users_service FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE SET NULL;

-- What happened: reporters pick one. Each type names the services it is sent to.
CREATE TABLE accident_types (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(255) NULL,
  -- the picture on the reporter's big button (one of the icons the app knows)
  icon VARCHAR(30) NOT NULL DEFAULT 'car',
  sort_order SMALLINT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_accident_types_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE accident_type_services (
  type_id BIGINT UNSIGNED NOT NULL,
  service_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (type_id, service_id),
  KEY idx_ats_service (service_id),
  CONSTRAINT fk_ats_type FOREIGN KEY (type_id) REFERENCES accident_types(id) ON DELETE CASCADE,
  CONSTRAINT fk_ats_service FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A starting list, so a new installation can take reports at once. Admins
-- rename, add, switch off or delete any of them.
INSERT INTO services (name, kind, description) VALUES
  ('Traffic police', 'police', 'Secures the scene, directs traffic and records the accident'),
  ('Ambulance', 'medical', 'Treats and carries the injured'),
  ('Fire and rescue', 'fire', 'Puts out fires and frees people trapped in vehicles');

INSERT INTO accident_types (name, description, icon, sort_order) VALUES
  ('Collision', 'Vehicles hit each other', 'car', 1),
  ('Motorcycle', 'A motorcycle or moto-taxi is involved', 'bike', 2),
  ('Pedestrian hit', 'Someone on foot was hit', 'walk', 3),
  ('Bus or truck', 'A bus, lorry or truck is involved', 'truck', 4),
  ('Rollover or off the road', 'A vehicle overturned or left the road', 'rollover', 5),
  ('Vehicle on fire', 'A vehicle is burning or smoking', 'fire', 6),
  ('Something else', 'Any other road accident', 'alert', 7);

-- Every type goes to the police; fires also to fire and rescue (injuries add the ambulance when reported)
INSERT INTO accident_type_services (type_id, service_id)
  SELECT t.id, s.id FROM accident_types t INNER JOIN services s ON s.kind = 'police';
INSERT INTO accident_type_services (type_id, service_id)
  SELECT t.id, s.id FROM accident_types t INNER JOIN services s ON s.kind = 'fire' WHERE t.icon IN ('fire', 'rollover');
