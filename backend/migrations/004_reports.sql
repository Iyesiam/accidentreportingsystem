-- Accident reports. Anyone can send one from a phone, signed in or not: a
-- guest may leave a name and phone number, and follows the report from a
-- private link (visitor_key, as HelpDesk's guest tickets). Signed-in
-- reporters also see their reports in their account (reported_by).
--
-- A report is sent at once to the services its type and details call for:
-- one dispatch per service, each with its own status, worked by that
-- service's staff. The report's own status follows its dispatches (help on
-- the way, on scene, cleared) until an admin closes it, or rejects it as
-- false or a duplicate. Reports no service has (none matched, all declined,
-- or escalated by service staff) wait in the admins' queue.
CREATE TABLE reports (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  reference VARCHAR(12) NOT NULL,
  type_id BIGINT UNSIGNED NULL,
  description TEXT NULL,
  severity VARCHAR(10) NOT NULL DEFAULT 'minor',
  injured_count SMALLINT UNSIGNED NULL,
  vehicles_count SMALLINT UNSIGNED NULL,
  people_trapped TINYINT(1) NOT NULL DEFAULT 0,
  on_fire TINYINT(1) NOT NULL DEFAULT 0,
  blocking_road TINYINT(1) NOT NULL DEFAULT 0,
  -- where: the phone's position (and how sure it was, in metres), and words for it
  latitude DECIMAL(9,6) NOT NULL,
  longitude DECIMAL(9,6) NOT NULL,
  accuracy_m INT UNSIGNED NULL,
  place VARCHAR(255) NULL,
  occurred_at DATETIME NOT NULL,
  status VARCHAR(12) NOT NULL DEFAULT 'received',
  queue VARCHAR(10) NOT NULL DEFAULT 'services',
  source VARCHAR(10) NOT NULL DEFAULT 'public',
  duplicate_of BIGINT UNSIGNED NULL,
  reported_by BIGINT UNSIGNED NULL,
  contact_name VARCHAR(191) NULL,
  contact_phone VARCHAR(20) NULL,
  visitor_key CHAR(32) NOT NULL,
  last_update_by BIGINT UNSIGNED NULL,
  verified_at DATETIME NULL,
  escalated_at DATETIME NULL,
  -- the first time a service acknowledged it, for response times
  first_response_at DATETIME NULL,
  cleared_at DATETIME NULL,
  closed_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_reports_reference (reference),
  UNIQUE KEY uq_reports_visitor_key (visitor_key),
  KEY idx_reports_status (status, created_at),
  KEY idx_reports_queue (queue, status),
  KEY idx_reports_reported_by (reported_by, created_at),
  KEY idx_reports_place (latitude, longitude),
  KEY idx_reports_created (created_at),
  CONSTRAINT fk_reports_type FOREIGN KEY (type_id) REFERENCES accident_types(id) ON DELETE SET NULL,
  CONSTRAINT fk_reports_duplicate FOREIGN KEY (duplicate_of) REFERENCES reports(id) ON DELETE SET NULL,
  CONSTRAINT fk_reports_reported_by FOREIGN KEY (reported_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_reports_last_update_by FOREIGN KEY (last_update_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_reports_severity CHECK (severity IN ('minor', 'moderate', 'severe', 'fatal')),
  CONSTRAINT chk_reports_status CHECK (status IN ('received', 'verified', 'responding', 'on_scene', 'cleared', 'closed', 'rejected')),
  CONSTRAINT chk_reports_queue CHECK (queue IN ('services', 'admins')),
  CONSTRAINT chk_reports_source CHECK (source IN ('public', 'staff')),
  CONSTRAINT chk_reports_latitude CHECK (latitude BETWEEN -90 AND 90),
  CONSTRAINT chk_reports_longitude CHECK (longitude BETWEEN -180 AND 180)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One per service a report was sent to, with that service's own progress
CREATE TABLE report_dispatches (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  report_id BIGINT UNSIGNED NOT NULL,
  service_id BIGINT UNSIGNED NOT NULL,
  status VARCHAR(12) NOT NULL DEFAULT 'notified',
  -- the service staff member handling it
  assigned_to BIGINT UNSIGNED NULL,
  -- who sent it there: null when routing did it on arrival
  sent_by BIGINT UNSIGNED NULL,
  acknowledged_at DATETIME NULL,
  arrived_at DATETIME NULL,
  completed_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_dispatch_report_service (report_id, service_id),
  KEY idx_dispatch_service (service_id, status, created_at),
  KEY idx_dispatch_assigned (assigned_to, status),
  CONSTRAINT fk_dispatch_report FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE CASCADE,
  CONSTRAINT fk_dispatch_service FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE RESTRICT,
  CONSTRAINT fk_dispatch_assigned FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_dispatch_sent_by FOREIGN KEY (sent_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_dispatch_status CHECK (status IN ('notified', 'acknowledged', 'en_route', 'on_scene', 'completed', 'declined'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Append only: every step on a report. A status change is the report's (or,
-- with dispatch_id, one service's) status before and after, with a comment.
-- Internal updates are among staff; the rest the reporter sees. A guest
-- reporter's own messages have no author.
CREATE TABLE report_updates (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  report_id BIGINT UNSIGNED NOT NULL,
  dispatch_id BIGINT UNSIGNED NULL,
  author_id BIGINT UNSIGNED NULL,
  from_status VARCHAR(12) NULL,
  to_status VARCHAR(12) NULL,
  comment TEXT NOT NULL,
  internal TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_report_updates_report (report_id, id),
  KEY idx_report_updates_author (author_id),
  CONSTRAINT fk_report_updates_report FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE CASCADE,
  CONSTRAINT fk_report_updates_dispatch FOREIGN KEY (dispatch_id) REFERENCES report_dispatches(id) ON DELETE SET NULL,
  CONSTRAINT fk_report_updates_author FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Photos and videos sent with a report or one of its updates. Uploaded
-- first, claimed by the message that sends them (a claim token, of which
-- only the hash is kept); unclaimed uploads are removed after a day.
-- public_key is the file's address (/files/<key>), shown only to those who
-- may see the message it belongs to.
CREATE TABLE report_attachments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  public_key CHAR(32) NOT NULL,
  claim_token_hash CHAR(64) NOT NULL,
  report_id BIGINT UNSIGNED NULL,
  update_id BIGINT UNSIGNED NULL,
  storage_file VARCHAR(120) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  size_bytes INT UNSIGNED NOT NULL,
  is_image TINYINT(1) NOT NULL DEFAULT 0,
  is_video TINYINT(1) NOT NULL DEFAULT 0,
  uploaded_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  attached_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_report_attachments_public_key (public_key),
  KEY idx_report_attachments_report (report_id, update_id),
  KEY idx_report_attachments_unclaimed (report_id, created_at),
  CONSTRAINT fk_report_attachments_report FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE CASCADE,
  CONSTRAINT fk_report_attachments_update FOREIGN KEY (update_id) REFERENCES report_updates(id) ON DELETE CASCADE,
  CONSTRAINT fk_report_attachments_uploader FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
