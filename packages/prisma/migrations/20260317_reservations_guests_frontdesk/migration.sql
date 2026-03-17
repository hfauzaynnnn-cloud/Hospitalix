-- Migration for guest, company, travel agent, reservation and stay models.

CREATE TYPE guest_contact_type AS ENUM ('email', 'phone', 'address');

CREATE TYPE reservation_status AS ENUM (
  'new',
  'tentative',
  'confirmed',
  'checked_in',
  'checked_out',
  'cancelled',
  'no_show'
);

CREATE TABLE guest_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL,
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  email VARCHAR(255),
  phone VARCHAR(50),
  date_of_birth DATE,
  language_code VARCHAR(10),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX uq_guest_property_email
  ON guest_profiles(property_id, email)
  WHERE email IS NOT NULL;

ALTER TABLE guest_profiles
  ADD CONSTRAINT fk_guest_profiles_property
  FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE;

CREATE TABLE guest_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guest_id UUID NOT NULL,
  type guest_contact_type NOT NULL,
  value VARCHAR(255) NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE
);

ALTER TABLE guest_contacts
  ADD CONSTRAINT fk_guest_contacts_guest
  FOREIGN KEY (guest_id) REFERENCES guest_profiles(id) ON DELETE CASCADE;

CREATE TABLE guest_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guest_id UUID NOT NULL,
  document_type VARCHAR(50) NOT NULL,
  document_number VARCHAR(100) NOT NULL,
  issuing_country VARCHAR(2),
  expiry_date DATE
);

ALTER TABLE guest_documents
  ADD CONSTRAINT fk_guest_documents_guest
  FOREIGN KEY (guest_id) REFERENCES guest_profiles(id) ON DELETE CASCADE;

CREATE TABLE guest_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guest_id UUID NOT NULL,
  key VARCHAR(100) NOT NULL,
  value VARCHAR(255) NOT NULL
);

CREATE UNIQUE INDEX uq_guest_preferences_guest_key
  ON guest_preferences(guest_id, key);

ALTER TABLE guest_preferences
  ADD CONSTRAINT fk_guest_preferences_guest
  FOREIGN KEY (guest_id) REFERENCES guest_profiles(id) ON DELETE CASCADE;

CREATE TABLE guest_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guest_id UUID NOT NULL,
  property_id UUID NOT NULL,
  created_by_user_id UUID NOT NULL,
  content TEXT NOT NULL,
  is_internal BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE guest_notes
  ADD CONSTRAINT fk_guest_notes_guest
  FOREIGN KEY (guest_id) REFERENCES guest_profiles(id) ON DELETE CASCADE;

ALTER TABLE guest_notes
  ADD CONSTRAINT fk_guest_notes_property
  FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE;

CREATE TABLE guest_blacklist (
  guest_id UUID PRIMARY KEY,
  property_id UUID NOT NULL,
  reason TEXT NOT NULL,
  effective_from DATE NOT NULL,
  effective_to DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE guest_blacklist
  ADD CONSTRAINT fk_guest_blacklist_guest
  FOREIGN KEY (guest_id) REFERENCES guest_profiles(id) ON DELETE CASCADE;

ALTER TABLE guest_blacklist
  ADD CONSTRAINT fk_guest_blacklist_property
  FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE;

CREATE TABLE company_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL,
  name VARCHAR(150) NOT NULL,
  billing_address TEXT,
  tax_id VARCHAR(50),
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE company_accounts
  ADD CONSTRAINT fk_company_accounts_property
  FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE;

CREATE TABLE travel_agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL,
  name VARCHAR(150) NOT NULL,
  iata_number VARCHAR(20),
  commission_pct NUMERIC(5,2),
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE travel_agents
  ADD CONSTRAINT fk_travel_agents_property
  FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE;

CREATE TABLE reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL,
  guest_profile_id UUID NOT NULL,
  confirmation_number VARCHAR(50) NOT NULL UNIQUE,
  status reservation_status NOT NULL DEFAULT 'new',
  arrival_date DATE NOT NULL,
  departure_date DATE NOT NULL,
  booked_at TIMESTAMPTZ NOT NULL,
  source VARCHAR(20) NOT NULL,
  channel_id UUID,
  external_reference VARCHAR(100)
);

CREATE INDEX idx_res_dates
  ON reservations(property_id, arrival_date, departure_date);

ALTER TABLE reservations
  ADD CONSTRAINT fk_reservations_property
  FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE;

ALTER TABLE reservations
  ADD CONSTRAINT fk_reservations_guest_profile
  FOREIGN KEY (guest_profile_id) REFERENCES guest_profiles(id) ON DELETE CASCADE;

CREATE TABLE reservation_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id UUID NOT NULL,
  room_type_id UUID NOT NULL,
  room_id UUID,
  adults INTEGER NOT NULL,
  children INTEGER NOT NULL,
  total_amount NUMERIC(12,2) NOT NULL,
  currency VARCHAR(3) NOT NULL
);

ALTER TABLE reservation_rooms
  ADD CONSTRAINT fk_reservation_rooms_reservation
  FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE;

CREATE TABLE reservation_daily_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_room_id UUID NOT NULL,
  date DATE NOT NULL,
  rate_amount NUMERIC(12,2) NOT NULL,
  rate_plan_id UUID
);

CREATE INDEX idx_daily_rates
  ON reservation_daily_rates(date, reservation_room_id);

ALTER TABLE reservation_daily_rates
  ADD CONSTRAINT fk_daily_rates_room
  FOREIGN KEY (reservation_room_id) REFERENCES reservation_rooms(id) ON DELETE CASCADE;

CREATE TABLE reservation_guests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id UUID NOT NULL,
  guest_profile_id UUID NOT NULL,
  role VARCHAR(20) NOT NULL
);

ALTER TABLE reservation_guests
  ADD CONSTRAINT fk_reservation_guests_reservation
  FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE;

ALTER TABLE reservation_guests
  ADD CONSTRAINT fk_reservation_guests_guest
  FOREIGN KEY (guest_profile_id) REFERENCES guest_profiles(id) ON DELETE CASCADE;

CREATE TABLE reservation_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id UUID NOT NULL,
  from_status reservation_status,
  to_status reservation_status NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL,
  changed_by_user_id UUID,
  reason TEXT
);

CREATE INDEX idx_status_history_reservation
  ON reservation_status_history(reservation_id, changed_at);

ALTER TABLE reservation_status_history
  ADD CONSTRAINT fk_status_history_reservation
  FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE;

CREATE TABLE reservation_source_metadata (
  reservation_id UUID PRIMARY KEY,
  raw JSONB NOT NULL
);

ALTER TABLE reservation_source_metadata
  ADD CONSTRAINT fk_source_metadata_reservation
  FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE;

CREATE TABLE reservation_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id UUID NOT NULL,
  property_id UUID NOT NULL,
  created_by_user_id UUID NOT NULL,
  content TEXT NOT NULL,
  is_internal BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE reservation_notes
  ADD CONSTRAINT fk_reservation_notes_reservation
  FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE;

ALTER TABLE reservation_notes
  ADD CONSTRAINT fk_reservation_notes_property
  FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE;

CREATE TABLE reservation_special_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id UUID NOT NULL,
  code VARCHAR(50) NOT NULL,
  description VARCHAR(255) NOT NULL
);

ALTER TABLE reservation_special_requests
  ADD CONSTRAINT fk_special_requests_reservation
  FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE;

CREATE TABLE stay_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id UUID NOT NULL,
  room_id UUID,
  status VARCHAR(20) NOT NULL,
  checked_in_at TIMESTAMPTZ,
  checked_out_at TIMESTAMPTZ
);

ALTER TABLE stay_records
  ADD CONSTRAINT fk_stay_records_reservation
  FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE CASCADE;

-- Financial tables

CREATE TYPE folio_status AS ENUM ('open', 'settled', 'void');

CREATE TYPE posting_type AS ENUM ('charge', 'payment', 'refund', 'adjustment');

CREATE TABLE folios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL,
  reservation_id UUID,
  status folio_status NOT NULL DEFAULT 'open',
  balance NUMERIC(12,2) NOT NULL DEFAULT 0.0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE folios
  ADD CONSTRAINT fk_folios_property
  FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE;

ALTER TABLE folios
  ADD CONSTRAINT fk_folios_reservation
  FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE SET NULL;

CREATE TABLE folio_windows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  folio_id UUID NOT NULL,
  name VARCHAR(50) NOT NULL
);

ALTER TABLE folio_windows
  ADD CONSTRAINT fk_folio_windows_folio
  FOREIGN KEY (folio_id) REFERENCES folios(id) ON DELETE CASCADE;

CREATE TABLE folio_postings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  folio_id UUID NOT NULL,
  window_id UUID,
  type posting_type NOT NULL,
  code VARCHAR(50) NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  reference VARCHAR(255),
  is_void BOOLEAN NOT NULL DEFAULT FALSE,
  voided_by UUID,
  posted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  business_date DATE NOT NULL,
  parent_posting_id UUID
);

CREATE INDEX idx_postings_business_date ON folio_postings(business_date);

ALTER TABLE folio_postings
  ADD CONSTRAINT fk_postings_folio
  FOREIGN KEY (folio_id) REFERENCES folios(id) ON DELETE CASCADE;

ALTER TABLE folio_postings
  ADD CONSTRAINT fk_postings_window
  FOREIGN KEY (window_id) REFERENCES folio_windows(id) ON DELETE SET NULL;

CREATE TABLE payment_methods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL,
  code VARCHAR(50) NOT NULL,
  name VARCHAR(100) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

ALTER TABLE payment_methods
  ADD CONSTRAINT fk_payment_methods_property
  FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX uq_payment_methods_property_code
  ON payment_methods(property_id, code);

CREATE TABLE payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL,
  folio_id UUID NOT NULL,
  payment_method_id UUID NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  currency VARCHAR(3) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'captured',
  reference VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE payments
  ADD CONSTRAINT fk_payments_property
  FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE;

ALTER TABLE payments
  ADD CONSTRAINT fk_payments_folio
  FOREIGN KEY (folio_id) REFERENCES folios(id) ON DELETE CASCADE;

ALTER TABLE payments
  ADD CONSTRAINT fk_payments_method
  FOREIGN KEY (payment_method_id) REFERENCES payment_methods(id) ON DELETE CASCADE;

CREATE TABLE refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE refunds
  ADD CONSTRAINT fk_refunds_payment
  FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE CASCADE;

CREATE TABLE invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL,
  folio_id UUID NOT NULL,
  number VARCHAR(50) NOT NULL UNIQUE,
  status VARCHAR(20) NOT NULL DEFAULT 'issued',
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE invoices
  ADD CONSTRAINT fk_invoices_property
  FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE;

ALTER TABLE invoices
  ADD CONSTRAINT fk_invoices_folio
  FOREIGN KEY (folio_id) REFERENCES folios(id) ON DELETE CASCADE;

CREATE TABLE invoice_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL,
  description VARCHAR(255) NOT NULL,
  amount NUMERIC(12,2) NOT NULL
);

ALTER TABLE invoice_lines
  ADD CONSTRAINT fk_invoice_lines_invoice
  FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE;

CREATE TABLE tax_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL,
  name VARCHAR(100) NOT NULL,
  amount NUMERIC(12,2) NOT NULL
);

ALTER TABLE tax_lines
  ADD CONSTRAINT fk_tax_lines_invoice
  FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE;

CREATE TABLE cashier_shifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL,
  user_id UUID NOT NULL,
  opened_at TIMESTAMPTZ NOT NULL,
  closed_at TIMESTAMPTZ
);

ALTER TABLE cashier_shifts
  ADD CONSTRAINT fk_cashier_shifts_property
  FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE;

ALTER TABLE cashier_shifts
  ADD CONSTRAINT fk_cashier_shifts_user
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

CREATE TABLE cashier_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shift_id UUID NOT NULL,
  type VARCHAR(50) NOT NULL,
  amount NUMERIC(12,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE cashier_events
  ADD CONSTRAINT fk_cashier_events_shift
  FOREIGN KEY (shift_id) REFERENCES cashier_shifts(id) ON DELETE CASCADE;

