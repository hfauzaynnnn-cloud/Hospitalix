CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE USER hospitalix_app WITH PASSWORD 'hospitalix_app';
GRANT CONNECT ON DATABASE hospitalix TO hospitalix_app;

-- Create test database
CREATE DATABASE hospitalix_test;
GRANT ALL PRIVILEGES ON DATABASE hospitalix_test TO hospitalix;
