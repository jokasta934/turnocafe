create table "at_user" ("id" text not null primary key, "name" text not null, "email" text not null unique, "emailVerified" integer not null, "image" text, "createdAt" date not null, "updatedAt" date not null);
--> statement-breakpoint
create table "at_session" ("id" text not null primary key, "expiresAt" date not null, "token" text not null unique, "createdAt" date not null, "updatedAt" date not null, "ipAddress" text, "userAgent" text, "userId" text not null references "at_user" ("id") on delete cascade);
--> statement-breakpoint
create table "at_account" ("id" text not null primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "at_user" ("id") on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" date, "refreshTokenExpiresAt" date, "scope" text, "password" text, "createdAt" date not null, "updatedAt" date not null);
--> statement-breakpoint
create table "at_verification" ("id" text not null primary key, "identifier" text not null, "value" text not null, "expiresAt" date not null, "createdAt" date not null, "updatedAt" date not null);
--> statement-breakpoint
create table "at_rate_limit" ("id" text not null primary key, "key" text not null unique, "count" integer not null, "lastRequest" bigint not null);
--> statement-breakpoint
create index "at_session_userId_idx" on "at_session" ("userId");
--> statement-breakpoint
create index "at_account_userId_idx" on "at_account" ("userId");
--> statement-breakpoint
create index "at_verification_identifier_idx" on "at_verification" ("identifier");
--> statement-breakpoint
CREATE TABLE tc_activation_claims (token_hash TEXT PRIMARY KEY NOT NULL, created_at TEXT NOT NULL);
