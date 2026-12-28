--
-- PostgreSQL database dump
--


-- Dumped from database version 17.6

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: appointment_guard(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.appointment_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
declare
  uid uuid := auth.uid();
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.status is distinct from 'requested' then
      raise exception 'A new appointment request starts as requested' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.status is distinct from old.status then
    if uid is not null and uid = old.patient_id then
      if not (old.status in ('requested', 'confirmed') and new.status = 'cancelled') then
        raise exception 'A patient may only cancel a request' using errcode = '42501';
      end if;
    elsif uid is not null and uid = old.provider_id then
      if not ((old.status = 'requested' and new.status in ('confirmed', 'declined'))
           or (old.status = 'confirmed' and new.status in ('completed', 'declined'))) then
        raise exception 'Cannot move an appointment from % to %', old.status, new.status using errcode = '42501';
      end if;
    else
      raise exception 'Not a party to this appointment' using errcode = '42501';
    end if;
  end if;
  -- Only the provider sets a time, and only when confirming a request.
  if new.requested_time is distinct from old.requested_time
     and not (uid is not null and uid = old.provider_id and old.status = 'requested' and new.status = 'confirmed') then
    raise exception 'Only the provider confirming a request can set its time' using errcode = '42501';
  end if;
  return new;
end $$;


--
-- Name: appointment_npi_guard(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.appointment_npi_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  if current_user in ('anon', 'authenticated') and new.npi is not null
     and not public.npi_belongs_to(new.npi, new.provider_id) then
    raise exception 'That NPI is not one of this provider''s listings' using errcode = '42501';
  end if;
  return new;
end $$;


--
-- Name: listing_events_add(date, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.listing_events_add(p_day date, p_rows jsonb) RETURNS void
    LANGUAGE sql
    SET search_path TO 'public'
    AS $$
  insert into public.listing_events (npi, event, day, n)
  select r->>'npi', r->>'event', p_day, greatest(1, least(1000, (r->>'n')::int))
  from jsonb_array_elements(p_rows) r
  order by 1, 2   -- one lock order, so two sends at once cannot deadlock
  on conflict (npi, day, event) do update set n = public.listing_events.n + excluded.n;
$$;


--
-- Name: npi_belongs_to(text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.npi_belongs_to(p_npi text, p_account uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  select exists (select 1 from public.provider_profiles where id = p_account and npi = p_npi)
      or exists (select 1 from public.provider_npis where account_id = p_account and npi = p_npi)
$$;


--
-- Name: npi_claimed_once(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.npi_claimed_once() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
begin
  if tg_table_name = 'provider_profiles' then
    if exists (select 1 from public.provider_npis where npi = new.npi) then
      raise exception 'NPI % is already part of another account', new.npi using errcode = '23505';
    end if;
  else
    if exists (select 1 from public.provider_profiles where npi = new.npi) then
      raise exception 'NPI % is already registered as an account', new.npi using errcode = '23505';
    end if;
  end if;
  return new;
end $$;


--
-- Name: product_events_add(date, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.product_events_add(p_day date, p_rows jsonb) RETURNS void
    LANGUAGE sql
    SET search_path TO 'public'
    AS $$
  insert into public.product_events (day, page, kind, name, n)
  select p_day, r->>'page', r->>'kind', r->>'name', greatest(1, least(1000, (r->>'n')::int))
  from jsonb_array_elements(p_rows) r
  on conflict (day, page, kind, name) do update set n = public.product_events.n + excluded.n;
$$;


--
-- Name: provider_name_guard(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.provider_name_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  if current_user in ('anon', 'authenticated') and new.org_name is distinct from old.org_name then
    raise exception 'A new public name is reviewed first' using errcode = '42501';
  end if;
  return new;
end $$;


--
-- Name: touch_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.touch_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  new.updated_at = now();
  return new;
end $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: access_codes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.access_codes (
    id integer NOT NULL,
    request_id integer,
    email character varying(255) NOT NULL,
    code character varying(10) NOT NULL,
    expires_at timestamp without time zone NOT NULL,
    used boolean DEFAULT false,
    created_at timestamp without time zone DEFAULT now()
);


--
-- Name: access_codes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.access_codes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: access_codes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.access_codes_id_seq OWNED BY public.access_codes.id;


--
-- Name: access_e2sfca; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.access_e2sfca (
    zip text NOT NULL,
    specialty text NOT NULL,
    per_1k numeric NOT NULL,
    catchment_minutes integer NOT NULL,
    state text NOT NULL,
    computed_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE access_e2sfca; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.access_e2sfca IS 'Drive-time E2SFCA access per ZIP and scored specialty; written only by access-dry-run.yml apply';


--
-- Name: access_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.access_requests (
    id integer NOT NULL,
    name character varying(255) NOT NULL,
    email character varying(255) NOT NULL,
    organization character varying(255),
    reason text,
    status character varying(20) DEFAULT 'pending'::character varying,
    created_at timestamp without time zone DEFAULT now()
);


--
-- Name: access_requests_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.access_requests_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: access_requests_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.access_requests_id_seq OWNED BY public.access_requests.id;


--
-- Name: appointment_briefings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.appointment_briefings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    appointment_id uuid NOT NULL,
    generated_at timestamp with time zone DEFAULT now() NOT NULL,
    source text DEFAULT 'profile_only'::text NOT NULL,
    narrative_source text DEFAULT 'deterministic'::text NOT NULL,
    summary jsonb NOT NULL
);


--
-- Name: appointment_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.appointment_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    patient_id uuid NOT NULL,
    provider_id uuid NOT NULL,
    status text DEFAULT 'requested'::text NOT NULL,
    requested_time timestamp with time zone,
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    npi text
);


--
-- Name: audit_findings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_findings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    audit_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    npi text NOT NULL,
    provider_name text,
    address_checked text,
    confidence numeric,
    verdict text,
    signals jsonb,
    narrative text,
    CONSTRAINT audit_findings_confidence_chk CHECK (((confidence IS NULL) OR ((confidence >= (0)::numeric) AND (confidence <= (1)::numeric)))),
    CONSTRAINT audit_findings_verdict_chk CHECK (((verdict IS NULL) OR (verdict = ANY (ARRAY['likely_accurate'::text, 'likely_stale'::text, 'likely_inactive'::text, 'excluded'::text, 'unverifiable'::text]))))
);


--
-- Name: audit_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_log (
    id bigint NOT NULL,
    actor uuid,
    actor_role text,
    action text NOT NULL,
    target text,
    detail jsonb,
    ip text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: audit_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.audit_log ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.audit_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: callback_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.callback_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    npi text NOT NULL,
    name text NOT NULL,
    phone text NOT NULL,
    best_time text NOT NULL,
    status text DEFAULT 'new'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT callback_requests_best_time_check CHECK ((best_time = ANY (ARRAY['morning'::text, 'afternoon'::text, 'evening'::text, 'any'::text]))),
    CONSTRAINT callback_requests_name_check CHECK (((char_length(name) >= 1) AND (char_length(name) <= 80))),
    CONSTRAINT callback_requests_npi_check CHECK ((npi ~ '^[0-9]{10}$'::text)),
    CONSTRAINT callback_requests_phone_check CHECK ((phone ~ '^[2-9][0-9]{2}[2-9][0-9]{6}$'::text)),
    CONSTRAINT callback_requests_status_check CHECK ((status = ANY (ARRAY['new'::text, 'called'::text, 'closed'::text])))
);


--
-- Name: cdc_places; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cdc_places (
    zip text NOT NULL,
    measureid text NOT NULL,
    categoryid text,
    short_text text,
    measure text,
    value numeric,
    low_confidence_limit numeric,
    high_confidence_limit numeric,
    data_year integer,
    pop_18plus integer,
    total_population integer,
    refreshed_at timestamp with time zone DEFAULT now() NOT NULL,
    lat numeric,
    lon numeric
);


--
-- Name: census_acs_zcta; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.census_acs_zcta (
    zip text NOT NULL,
    state text,
    acs_year integer NOT NULL,
    pop_total integer,
    households integer,
    median_hh_income integer,
    poverty_universe integer,
    poverty_below integer,
    income_bands jsonb NOT NULL,
    age_male jsonb NOT NULL,
    age_female jsonb NOT NULL,
    race jsonb NOT NULL,
    education jsonb NOT NULL,
    refreshed_at timestamp with time zone DEFAULT now() NOT NULL,
    ins_universe integer,
    ins_uninsured integer,
    ins_medicare integer,
    ins_medicaid integer,
    pop_prior integer,
    pop_prior_year integer,
    signals jsonb
);


--
-- Name: clinic_secondary_locations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinic_secondary_locations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    parent_npi text NOT NULL,
    entity_type text NOT NULL,
    name text,
    primary_taxonomy text,
    address text,
    address2 text,
    city text,
    state text,
    zip text,
    latitude double precision,
    longitude double precision,
    geocode_precision text,
    location_type text DEFAULT 'secondary'::text NOT NULL,
    source text DEFAULT 'nppes_bulk_march_2026'::text NOT NULL,
    refreshed_at timestamp with time zone DEFAULT now() NOT NULL,
    taxonomy_code text,
    taxonomy_code_source text,
    CONSTRAINT clinic_secondary_locations_entity_type_check CHECK ((entity_type = ANY (ARRAY['1'::text, '2'::text])))
);


--
-- Name: clinician_medicare_sites; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinician_medicare_sites (
    npi text NOT NULL,
    address text NOT NULL,
    city text,
    state text,
    zip text NOT NULL,
    facility text,
    release_date date
);


--
-- Name: clinician_status; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinician_status (
    npi text NOT NULL,
    ind_pac_id text,
    grad_year smallint,
    telehealth boolean DEFAULT false NOT NULL,
    sites smallint NOT NULL,
    org_pac_ids text[] DEFAULT '{}'::text[] NOT NULL,
    cms_specialty text,
    release_date date NOT NULL,
    medicare_assignment text,
    CONSTRAINT clinician_status_assignment_check CHECK ((medicare_assignment = ANY (ARRAY['Y'::text, 'M'::text])))
);


--
-- Name: COLUMN clinician_status.medicare_assignment; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.clinician_status.medicare_assignment IS 'CMS ind_assgn: Y accepts Medicare''s approved amount as full payment, M may charge more, null unknown';


--
-- Name: clinician_weight; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinician_weight (
    npi text NOT NULL,
    w real NOT NULL,
    CONSTRAINT clinician_weight_w_check CHECK (((w > (0)::double precision) AND (w <= (1)::double precision)))
);


--
-- Name: clinics; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinics (
    id integer NOT NULL,
    npi character varying(20),
    name character varying(255),
    address character varying(255),
    city character varying(100),
    state character varying(2),
    zip character varying(5),
    latitude numeric(10,8),
    longitude numeric(11,8),
    primary_taxonomy character varying(255),
    created_at timestamp without time zone DEFAULT now(),
    taxonomy_code text,
    taxonomy_code_source text,
    phone text,
    fax text,
    org_fax text,
    org_fax_npi text,
    org_fax_name text
);


--
-- Name: COLUMN clinics.phone; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.clinics.phone IS 'Practice phone from NPPES (10 digits), filled by org-phone-backfill';


--
-- Name: COLUMN clinics.fax; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.clinics.fax IS 'Practice fax from NPPES (10 digits), filled by fax-backfill';


--
-- Name: COLUMN clinics.org_fax; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.clinics.org_fax IS 'Always null: present so one select list serves both directory tables (048)';


--
-- Name: clinics_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.clinics_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: clinics_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.clinics_id_seq OWNED BY public.clinics.id;


--
-- Name: cms_county_utilization; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cms_county_utilization (
    id integer NOT NULL,
    fips character varying(5),
    county_name character varying(100),
    year character varying(4),
    total_beneficiaries numeric,
    er_visits numeric,
    er_visits_per_1000 numeric,
    ip_stays numeric,
    ip_stays_per_1000 numeric,
    readmissions numeric,
    readmission_rate numeric,
    dialysis_users numeric,
    dialysis_visits_per_1000 numeric,
    snf_users numeric,
    home_health_users numeric,
    hospice_users numeric,
    chf_admits_lt65 numeric,
    chf_admits_65_74 numeric,
    chf_admits_75plus numeric,
    diabetes_admits_lt65 numeric,
    diabetes_admits_65_74 numeric,
    diabetes_admits_75plus numeric,
    copd_admits_lt65 numeric,
    copd_admits_65_74 numeric,
    copd_admits_75plus numeric,
    htn_admits_lt65 numeric,
    htn_admits_65_74 numeric,
    htn_admits_75plus numeric,
    pneumonia_admits_lt65 numeric,
    pneumonia_admits_65_74 numeric,
    pneumonia_admits_75plus numeric,
    uti_admits_lt65 numeric,
    uti_admits_65_74 numeric,
    uti_admits_75plus numeric,
    amputation_admits_lt65 numeric,
    amputation_admits_65_74 numeric,
    amputation_admits_75plus numeric,
    per_capita_payment numeric,
    per_capita_std_payment numeric,
    created_at timestamp without time zone DEFAULT now(),
    pqi_year character varying(4)
);


--
-- Name: cms_county_utilization_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.cms_county_utilization_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: cms_county_utilization_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.cms_county_utilization_id_seq OWNED BY public.cms_county_utilization.id;


--
-- Name: cms_procedures_full; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cms_procedures_full (
    id integer NOT NULL,
    npi character varying(10),
    provider_name text,
    first_name text,
    credentials text,
    entity_code character varying(2),
    address1 text,
    address2 text,
    city text,
    state character varying(2),
    zip character varying(5),
    fips character varying(2),
    ruca text,
    ruca_desc text,
    specialty text,
    medicare_participating character varying(1),
    hcpcs_cd character varying(10),
    hcpcs_desc text,
    hcpcs_drug_ind character varying(1),
    place_of_service character varying(1),
    tot_benes numeric,
    tot_srvcs numeric,
    tot_bene_day_srvcs numeric,
    avg_sbmtd_chrg numeric,
    avg_mdcr_alowd_amt numeric,
    avg_mdcr_pymt_amt numeric,
    avg_mdcr_stdzd_amt numeric,
    created_at timestamp without time zone DEFAULT now()
);


--
-- Name: cms_procedures_full_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.cms_procedures_full_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: cms_procedures_full_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.cms_procedures_full_id_seq OWNED BY public.cms_procedures_full.id;


--
-- Name: cms_provider_cache; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cms_provider_cache (
    npi text NOT NULL,
    found boolean NOT NULL,
    first_name text,
    last_name text,
    credential text,
    gender text,
    primary_specialty text,
    secondary_specialties text[],
    medical_school text,
    graduation_year text,
    telehealth boolean,
    facility text,
    org_pac_id text,
    group_size text,
    address text,
    phone text,
    medicare_participant boolean,
    medicare_assignment text,
    fetched_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: cms_zip_procedures; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cms_zip_procedures (
    id integer NOT NULL,
    zip character varying(5),
    specialty character varying(100),
    rank integer,
    hcpcs_cd character varying(10),
    hcpcs_desc text,
    tot_benes integer,
    avg_mdcr_pymt numeric,
    created_at timestamp without time zone DEFAULT now()
);


--
-- Name: cms_zip_procedures_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.cms_zip_procedures_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: cms_zip_procedures_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.cms_zip_procedures_id_seq OWNED BY public.cms_zip_procedures.id;


--
-- Name: county_preventable_stays; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.county_preventable_stays (
    fips text NOT NULL,
    rate numeric NOT NULL,
    release_year integer NOT NULL,
    data_years text,
    loaded_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT county_preventable_stays_fips_check CHECK ((fips ~ '^\d{5}$'::text))
);


--
-- Name: demand_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.demand_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    zip text,
    taxonomies text[],
    payer text,
    source text,
    matched_count integer,
    CONSTRAINT demand_log_source_chk CHECK (((source IS NULL) OR (source = ANY (ARRAY['navigator'::text, 'specialty_browser'::text]))))
);


--
-- Name: demographics_raw; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.demographics_raw (
    id integer NOT NULL,
    zip character varying(5),
    state character varying(2),
    "Total Population" numeric,
    "Total: Under 6 years" numeric,
    "Total: 6 to 18 years" numeric,
    "Total: 19 to 25 years" numeric,
    "Total: 26 to 34 years" numeric,
    "Total: 35 to 44 years" numeric,
    "Total: 45 to 54 years" numeric,
    "Total: 55 to 64 years" numeric,
    "Total: 65 to 74 years" numeric,
    "Total: 75 years and older" numeric,
    "Total: Male" numeric,
    "Total: Female" numeric,
    "Total: White alone" numeric,
    "Total: Black or African American alone" numeric,
    "Total: American Indian and Alaska Native alone" numeric,
    "Total: Asian alone" numeric,
    "Total: Native Hawaiian and Other Pacific Islander alone" numeric,
    "Total: Some other race alone" numeric,
    "Total: Two or more races" numeric,
    "Total: Hispanic or Latino (of any race)" numeric,
    "Total: White alone, not Hispanic or Latino" numeric,
    "Total: Native born" numeric,
    "Total: Foreign born" numeric,
    "Total: Naturalized" numeric,
    "Total: Not a citizen" numeric,
    "Total: HH Income Pop" numeric,
    "Total: Under $25,000" numeric,
    "Total: $25,000 to $49,999" numeric,
    "Total: $50,000 to $74,999" numeric,
    "Total: $75,000 to $99,999" numeric,
    "Total: $100,000 and over" numeric,
    "Insured Population" numeric,
    "Insured: Under 6 years" numeric,
    "Insured: 6 to 18 years" numeric,
    "Insured: 19 to 25 years" numeric,
    "Insured: 26 to 34 years" numeric,
    "Insured: 35 to 44 years" numeric,
    "Insured: 45 to 54 years" numeric,
    "Insured: 55 to 64 years" numeric,
    "Insured: 65 to 74 years" numeric,
    "Insured: 75 years and older" numeric,
    "Insured: Male" numeric,
    "Insured: Female" numeric,
    "Insured: White alone" numeric,
    "Insured: Black or African American alone" numeric,
    "Insured: American Indian and Alaska Native alone" numeric,
    "Insured: Asian alone" numeric,
    "Insured: Native Hawaiian and Other Pacific Islander alone" numeric,
    "Insured: Some other race alone" numeric,
    "Insured: Two or more races" numeric,
    "Insured: Hispanic or Latino (of any race)" numeric,
    "Insured: White alone, not Hispanic or Latino" numeric,
    "Insured: Native born" numeric,
    "Insured: Foreign born" numeric,
    "Insured: Naturalized" numeric,
    "Insured: Not a citizen" numeric,
    "Insured: HH Income Pop" numeric,
    "Insured: Under $25,000" numeric,
    "Insured: $25,000 to $49,999" numeric,
    "Insured: $50,000 to $74,999" numeric,
    "Insured: $75,000 to $99,999" numeric,
    "Insured: $100,000 and over" numeric,
    created_at timestamp without time zone DEFAULT now()
);


--
-- Name: demographics_raw_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.demographics_raw_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: demographics_raw_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.demographics_raw_id_seq OWNED BY public.demographics_raw.id;


--
-- Name: directory_audits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.directory_audits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    label text,
    state text,
    zip_prefixes text[],
    provider_count integer,
    summary jsonb,
    status text DEFAULT 'pending'::text NOT NULL,
    CONSTRAINT directory_audits_status_chk CHECK ((status = ANY (ARRAY['pending'::text, 'complete'::text, 'failed'::text])))
);


--
-- Name: hpsa_designations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.hpsa_designations (
    id integer NOT NULL,
    discipline text,
    state text,
    county text,
    county_state text,
    hpsa_score numeric,
    hpsa_type text,
    hpsa_subtype text,
    rural_status text,
    designation_population numeric,
    created_at timestamp without time zone DEFAULT now()
);


--
-- Name: hpsa_designations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.hpsa_designations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: hpsa_designations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.hpsa_designations_id_seq OWNED BY public.hpsa_designations.id;


--
-- Name: insurance_payers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.insurance_payers (
    id bigint NOT NULL,
    name text NOT NULL,
    state text,
    category text DEFAULT 'commercial'::text NOT NULL,
    sort_order integer DEFAULT 100 NOT NULL,
    active boolean DEFAULT true NOT NULL
);


--
-- Name: insurance_payers_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.insurance_payers ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.insurance_payers_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: leie_exclusions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.leie_exclusions (
    id bigint NOT NULL,
    npi text,
    last_name text,
    first_name text,
    mid_name text,
    business_name text,
    general text,
    specialty text,
    city text,
    state text,
    zip text,
    excl_type text,
    excl_date date,
    rein_date date
);


--
-- Name: leie_exclusions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.leie_exclusions ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.leie_exclusions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: listing_confirmations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.listing_confirmations (
    listing_id uuid NOT NULL,
    account_id uuid NOT NULL,
    npi text NOT NULL,
    confirmed_on date NOT NULL,
    CONSTRAINT listing_confirmations_npi_check CHECK ((npi ~ '^[0-9]{10}$'::text))
);


--
-- Name: listing_counts_zip; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.listing_counts_zip (
    k text NOT NULL,
    zip text NOT NULL,
    taxonomy_code text DEFAULT ''::text NOT NULL,
    src character(1) NOT NULL,
    n integer NOT NULL,
    w real NOT NULL,
    sites integer NOT NULL,
    pinned integer NOT NULL,
    lat double precision,
    lng double precision,
    built_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT listing_counts_zip_src_check CHECK ((src = ANY (ARRAY['c'::bpchar, 'i'::bpchar])))
);


--
-- Name: listing_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.listing_events (
    npi text NOT NULL,
    event text NOT NULL,
    day date NOT NULL,
    n bigint DEFAULT 0 NOT NULL,
    CONSTRAINT listing_events_event_check CHECK ((event = ANY (ARRAY['sheet_open'::text, 'call_tap'::text, 'directions_open'::text]))),
    CONSTRAINT listing_events_n_check CHECK ((n >= 0)),
    CONSTRAINT listing_events_npi_check CHECK ((npi ~ '^[0-9]{10}$'::text))
);


--
-- Name: listing_name_changes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.listing_name_changes (
    listing_id uuid NOT NULL,
    account_id uuid NOT NULL,
    npi text NOT NULL,
    proposed_name text,
    status text DEFAULT 'pending'::text NOT NULL,
    request_id uuid NOT NULL,
    requested_at timestamp with time zone DEFAULT now() NOT NULL,
    decided_at timestamp with time zone,
    CONSTRAINT listing_name_changes_npi_check CHECK ((npi ~ '^[0-9]{10}$'::text)),
    CONSTRAINT listing_name_changes_proposed_name_check CHECK (((char_length(proposed_name) >= 1) AND (char_length(proposed_name) <= 120))),
    CONSTRAINT listing_name_changes_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])))
);


--
-- Name: listing_reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.listing_reports (
    id bigint NOT NULL,
    npi text NOT NULL,
    issue text NOT NULL,
    source text DEFAULT 'patient_app'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT listing_reports_issue_check CHECK ((issue = ANY (ARRAY['closed'::text, 'moved'::text, 'wrong_phone'::text, 'wrong_specialty'::text, 'not_accepting'::text, 'other'::text]))),
    CONSTRAINT listing_reports_npi_check CHECK ((npi ~ '^[0-9]{10}$'::text)),
    CONSTRAINT listing_reports_source_check CHECK ((source = 'patient_app'::text))
);


--
-- Name: TABLE listing_reports; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.listing_reports IS 'Patient reports of a wrong listing (no free text, no user, no IP); service role only';


--
-- Name: listing_reports_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.listing_reports ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.listing_reports_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: market_benchmarks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.market_benchmarks (
    kind text NOT NULL,
    key text NOT NULL,
    data jsonb NOT NULL,
    refreshed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT market_benchmarks_kind_check CHECK ((kind = ANY (ARRAY['measure'::text, 'specialty'::text, 'state_density'::text, 'demand_model'::text, 'care_type'::text])))
);


--
-- Name: market_concentration; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.market_concentration (
    zip3 text NOT NULL,
    specialty text NOT NULL,
    clinicians integer NOT NULL,
    groups integer NOT NULL,
    hhi integer NOT NULL,
    top_group text,
    top_share numeric,
    release_date date,
    CONSTRAINT market_concentration_zip3_check CHECK ((zip3 ~ '^\d{3}$'::text))
);


--
-- Name: medicaid_procedures; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.medicaid_procedures (
    zip character varying(5) NOT NULL,
    specialty text NOT NULL,
    code character varying(5) NOT NULL,
    claims bigint NOT NULL,
    patient_months bigint NOT NULL,
    paid numeric(16,2) NOT NULL,
    providers integer NOT NULL,
    year smallint NOT NULL
);


--
-- Name: medicare_county_enrollment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.medicare_county_enrollment (
    fips text NOT NULL,
    state text NOT NULL,
    county text NOT NULL,
    data_year integer NOT NULL,
    data_month text NOT NULL,
    total_benes integer,
    original_medicare_benes integer,
    ma_and_other_benes integer,
    aged_total_benes integer,
    disabled_total_benes integer,
    refreshed_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: medicare_hospital_procedures; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.medicare_hospital_procedures (
    setting text NOT NULL,
    ccn character varying(10) NOT NULL,
    hospital text NOT NULL,
    zip character varying(5) NOT NULL,
    code character varying(10) NOT NULL,
    description text,
    patients integer,
    services integer,
    avg_charge numeric(14,2),
    avg_allowed numeric(14,2),
    avg_paid numeric(14,2),
    year smallint NOT NULL,
    CONSTRAINT medicare_hospital_procedures_setting_check CHECK ((setting = ANY (ARRAY['outpatient'::text, 'inpatient'::text])))
);


--
-- Name: medicare_hospitals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.medicare_hospitals (
    ccn character varying(10) NOT NULL,
    hospital text NOT NULL,
    zip character varying(5) NOT NULL,
    lat double precision,
    lon double precision,
    year smallint NOT NULL
);


--
-- Name: medicare_procedures_zip; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.medicare_procedures_zip (
    zip text NOT NULL,
    specialty text NOT NULL,
    hcpcs_cd text NOT NULL,
    hcpcs_desc text,
    row_count integer NOT NULL,
    billers integer NOT NULL,
    tot_benes double precision,
    tot_srvcs double precision,
    sum_avg_charge double precision,
    sum_avg_allowed double precision,
    sum_avg_paid double precision,
    allowed_x_srvcs double precision,
    paid_x_srvcs double precision,
    srvcs_i double precision,
    paid_x_srvcs_i double precision,
    srvcs_o double precision,
    paid_x_srvcs_o double precision
);


--
-- Name: TABLE medicare_procedures_zip; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.medicare_procedures_zip IS 'cms_procedures_full summed per ZIP x specialty x code (procedure-summary.yml); public read';


--
-- Name: npi_activity; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.npi_activity (
    npi text NOT NULL,
    last_medicare_activity_year integer,
    medicare_services_count integer,
    pecos_enrolled boolean,
    source text,
    refreshed_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: patient_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.patient_profiles (
    id uuid NOT NULL,
    first_name text,
    last_name text,
    date_of_birth date,
    zip text,
    insurance_payer text,
    conditions text[] DEFAULT '{}'::text[] NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    concern_description text
);


--
-- Name: procedure_codes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.procedure_codes (
    code character varying(5) NOT NULL,
    description text NOT NULL,
    source text NOT NULL
);


--
-- Name: product_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_events (
    day date NOT NULL,
    page text NOT NULL,
    kind text NOT NULL,
    name text NOT NULL,
    n bigint DEFAULT 0 NOT NULL,
    CONSTRAINT product_events_kind_check CHECK ((kind = ANY (ARRAY['view'::text, 'step'::text, 'error'::text]))),
    CONSTRAINT product_events_n_check CHECK ((n >= 0)),
    CONSTRAINT product_events_name_check CHECK ((name ~ '^[a-z0-9_]{1,40}$'::text)),
    CONSTRAINT product_events_page_check CHECK ((page ~ '^[a-z]{2,20}$'::text))
);


--
-- Name: provider_individuals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.provider_individuals (
    npi text NOT NULL,
    name text,
    address text,
    city text,
    state text,
    zip text,
    primary_taxonomy text,
    phone text,
    latitude double precision,
    longitude double precision,
    enumeration_type text DEFAULT 'NPI-1'::text NOT NULL,
    source text DEFAULT 'nppes_zip_enrichment'::text NOT NULL,
    refreshed_at timestamp with time zone DEFAULT now() NOT NULL,
    affiliated_clinic_npi text,
    taxonomy_code text,
    taxonomy_code_source text,
    fax text,
    org_fax text,
    org_fax_npi text,
    org_fax_name text,
    address_source text,
    address_checked date,
    nppes_address text,
    nppes_city text,
    nppes_state text,
    nppes_zip text,
    nppes_latitude numeric,
    nppes_longitude numeric,
    CONSTRAINT provider_individuals_address_source_check CHECK ((address_source = 'medicare'::text))
);


--
-- Name: COLUMN provider_individuals.fax; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.provider_individuals.fax IS 'Practice fax from NPPES (10 digits), filled by fax-backfill';


--
-- Name: COLUMN provider_individuals.org_fax; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.provider_individuals.org_fax IS 'Fax of the organization this clinician bills through in Medicare, at the same address; only when fax is null (fax-via-org)';


--
-- Name: COLUMN provider_individuals.org_fax_npi; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.provider_individuals.org_fax_npi IS 'NPI of the organization org_fax belongs to';


--
-- Name: COLUMN provider_individuals.org_fax_name; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.provider_individuals.org_fax_name IS 'Name of the organization org_fax belongs to, shown as "via <name>"';


--
-- Name: provider_individuals_weighted; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.provider_individuals_weighted WITH (security_invoker='true') AS
 SELECT p.npi,
    p.zip,
    p.primary_taxonomy,
    p.taxonomy_code,
    p.latitude,
    p.longitude,
    COALESCE(cw.w, (1)::real) AS w
   FROM (public.provider_individuals p
     LEFT JOIN public.clinician_weight cw ON ((cw.npi = p.npi)));


--
-- Name: provider_insurance; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.provider_insurance (
    id bigint NOT NULL,
    provider_id uuid NOT NULL,
    payer_name text NOT NULL,
    plan_type text DEFAULT ''::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: provider_insurance_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.provider_insurance ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.provider_insurance_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: provider_locations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.provider_locations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    provider_id uuid NOT NULL,
    npi text,
    label text,
    address_line text NOT NULL,
    city text,
    state text,
    zip text,
    latitude double precision,
    longitude double precision,
    geocoded boolean DEFAULT false NOT NULL,
    verified boolean DEFAULT false NOT NULL,
    phone text,
    accepting_new_patients boolean,
    telehealth boolean,
    office_hours jsonb,
    hours_note text,
    is_primary boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: provider_npi_insurance; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.provider_npi_insurance (
    id bigint NOT NULL,
    npi_id uuid NOT NULL,
    payer_name text NOT NULL,
    plan_type text
);


--
-- Name: provider_npi_insurance_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.provider_npi_insurance ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.provider_npi_insurance_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: provider_npis; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.provider_npis (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    npi character(10) NOT NULL,
    entity_type smallint,
    first_name text,
    last_name text,
    org_name text,
    phone text,
    address_line text,
    city text,
    state character(2),
    zip text,
    taxonomy_code text,
    taxonomy_desc text,
    accepting_new_patients boolean,
    telehealth boolean,
    bio text,
    office_hours jsonb,
    appointment_minutes integer,
    booking_mode text DEFAULT 'phone'::text,
    booking_url text,
    hours_note text,
    review_status text DEFAULT 'pending'::text NOT NULL,
    review_reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT provider_npis_entity_type_check CHECK ((entity_type = ANY (ARRAY[1, 2]))),
    CONSTRAINT provider_npis_npi_check CHECK ((npi ~ '^[0-9]{10}$'::text)),
    CONSTRAINT provider_npis_review_status_check CHECK ((review_status = ANY (ARRAY['clear'::text, 'pending'::text, 'blocked'::text])))
);


--
-- Name: provider_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.provider_profiles (
    id uuid NOT NULL,
    npi character(10) NOT NULL,
    npi_verified boolean DEFAULT false NOT NULL,
    entity_type smallint,
    first_name text,
    last_name text,
    org_name text,
    phone text,
    address_line text,
    city text,
    state character(2),
    zip text,
    taxonomy_code text,
    taxonomy_desc text,
    accepting_new_patients boolean,
    telehealth boolean,
    bio text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    review_status text DEFAULT 'clear'::text NOT NULL,
    review_reason text,
    office_hours jsonb,
    appointment_minutes integer,
    booking_mode text DEFAULT 'phone'::text,
    booking_url text,
    hours_note text
);


--
-- Name: sahie_county; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sahie_county (
    fips text NOT NULL,
    county text,
    year integer NOT NULL,
    under65 integer,
    uninsured integer,
    uninsured_pct numeric,
    uninsured_pct_moe numeric,
    refreshed_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: saved_specialists; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.saved_specialists (
    account_id uuid NOT NULL,
    npi text NOT NULL,
    CONSTRAINT saved_specialists_npi_check CHECK ((npi ~ '^[0-9]{10}$'::text))
);


--
-- Name: taxonomy_map; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.taxonomy_map (
    nucc_code text NOT NULL,
    "grouping" text NOT NULL,
    classification text NOT NULL,
    specialization text DEFAULT ''::text NOT NULL,
    display_name text NOT NULL,
    section text NOT NULL,
    cms_specialty_code text DEFAULT ''::text NOT NULL,
    cms_specialty_name text DEFAULT ''::text NOT NULL,
    patient_specialties text[] DEFAULT '{}'::text[] NOT NULL,
    show_on_map boolean DEFAULT true NOT NULL,
    nucc_version text NOT NULL,
    loaded_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT taxonomy_map_nucc_code_check CHECK ((nucc_code ~ '^[0-9A-Z]{9}X$'::text)),
    CONSTRAINT taxonomy_map_section_check CHECK ((section = ANY (ARRAY['Individual'::text, 'Non-Individual'::text])))
);


--
-- Name: zip_centres; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.zip_centres (
    zip text NOT NULL,
    lat numeric NOT NULL,
    lon numeric NOT NULL,
    pop_18plus integer NOT NULL,
    source text DEFAULT 'census_gazetteer'::text NOT NULL,
    gazetteer_year integer,
    loaded_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: zip_county_crosswalk; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.zip_county_crosswalk (
    id bigint NOT NULL,
    zip text NOT NULL,
    fips text NOT NULL,
    state text NOT NULL,
    res_ratio numeric NOT NULL,
    data_year text,
    data_quarter text,
    refreshed_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: zip_county_crosswalk_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.zip_county_crosswalk ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.zip_county_crosswalk_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: zip_drive_minutes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.zip_drive_minutes (
    from_zip text NOT NULL,
    to_zip text NOT NULL,
    minutes smallint NOT NULL,
    state text NOT NULL,
    computed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT zip_drive_minutes_minutes_check CHECK (((minutes >= 1) AND (minutes <= 60)))
);


--
-- Name: TABLE zip_drive_minutes; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.zip_drive_minutes IS 'Car drive minutes between ZIP centres, pairs within 60 minutes; written only by access-dry-run.yml apply';


--
-- Name: zip_enrichment_queue; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.zip_enrichment_queue (
    zip text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    requested_at timestamp with time zone DEFAULT now() NOT NULL,
    last_enriched_at timestamp with time zone,
    attempts integer DEFAULT 0 NOT NULL,
    last_error text,
    CONSTRAINT zip_enrichment_queue_status_chk CHECK ((status = ANY (ARRAY['pending'::text, 'processing'::text, 'done'::text, 'failed'::text])))
);


--
-- Name: zip_geo; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.zip_geo WITH (security_invoker='true') AS
 SELECT cdc_places.zip,
    cdc_places.lat,
    cdc_places.lon,
    cdc_places.pop_18plus,
    'cdc_places'::text AS source
   FROM public.cdc_places
  WHERE (cdc_places.measureid = 'DENTAL'::text)
UNION ALL
 SELECT zip_centres.zip,
    zip_centres.lat,
    zip_centres.lon,
    zip_centres.pop_18plus,
    zip_centres.source
   FROM public.zip_centres;


--
-- Name: zip_market_scores; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.zip_market_scores (
    zip text NOT NULL,
    specialty text NOT NULL,
    state text,
    lat double precision,
    lng double precision,
    adults integer,
    score smallint,
    archetype text,
    archetype_name text,
    confidence text,
    patient_need smallint,
    viability smallint,
    access smallint,
    access_per_1k numeric,
    national_per_1k numeric,
    access_basis text,
    clinicians numeric,
    nearest_competitor_mi numeric,
    pay_yield_pct smallint,
    catchment_zips smallint,
    catchment_miles numeric,
    run_date date NOT NULL,
    CONSTRAINT zip_market_scores_zip_check CHECK ((zip ~ '^[0-9]{5}$'::text))
);


--
-- Name: zip_pop_centres; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.zip_pop_centres (
    zip text NOT NULL,
    lat double precision NOT NULL,
    lon double precision NOT NULL,
    pop integer NOT NULL,
    blocks integer NOT NULL,
    source text DEFAULT 'census_2020_blocks'::text NOT NULL
);


--
-- Name: access_codes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.access_codes ALTER COLUMN id SET DEFAULT nextval('public.access_codes_id_seq'::regclass);


--
-- Name: access_requests id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.access_requests ALTER COLUMN id SET DEFAULT nextval('public.access_requests_id_seq'::regclass);


--
-- Name: clinics id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinics ALTER COLUMN id SET DEFAULT nextval('public.clinics_id_seq'::regclass);


--
-- Name: cms_county_utilization id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_county_utilization ALTER COLUMN id SET DEFAULT nextval('public.cms_county_utilization_id_seq'::regclass);


--
-- Name: cms_procedures_full id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_procedures_full ALTER COLUMN id SET DEFAULT nextval('public.cms_procedures_full_id_seq'::regclass);


--
-- Name: cms_zip_procedures id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_zip_procedures ALTER COLUMN id SET DEFAULT nextval('public.cms_zip_procedures_id_seq'::regclass);


--
-- Name: demographics_raw id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.demographics_raw ALTER COLUMN id SET DEFAULT nextval('public.demographics_raw_id_seq'::regclass);


--
-- Name: hpsa_designations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hpsa_designations ALTER COLUMN id SET DEFAULT nextval('public.hpsa_designations_id_seq'::regclass);


--
-- Name: access_codes access_codes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.access_codes
    ADD CONSTRAINT access_codes_pkey PRIMARY KEY (id);


--
-- Name: access_e2sfca access_e2sfca_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.access_e2sfca
    ADD CONSTRAINT access_e2sfca_pkey PRIMARY KEY (zip, specialty);


--
-- Name: access_requests access_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.access_requests
    ADD CONSTRAINT access_requests_pkey PRIMARY KEY (id);


--
-- Name: appointment_briefings appointment_briefings_appointment_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointment_briefings
    ADD CONSTRAINT appointment_briefings_appointment_id_key UNIQUE (appointment_id);


--
-- Name: appointment_briefings appointment_briefings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointment_briefings
    ADD CONSTRAINT appointment_briefings_pkey PRIMARY KEY (id);


--
-- Name: appointment_requests appointment_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointment_requests
    ADD CONSTRAINT appointment_requests_pkey PRIMARY KEY (id);


--
-- Name: audit_findings audit_findings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_findings
    ADD CONSTRAINT audit_findings_pkey PRIMARY KEY (id);


--
-- Name: audit_log audit_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_log
    ADD CONSTRAINT audit_log_pkey PRIMARY KEY (id);


--
-- Name: callback_requests callback_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.callback_requests
    ADD CONSTRAINT callback_requests_pkey PRIMARY KEY (id);


--
-- Name: cdc_places cdc_places_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cdc_places
    ADD CONSTRAINT cdc_places_pkey PRIMARY KEY (zip, measureid);


--
-- Name: census_acs_zcta census_acs_zcta_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.census_acs_zcta
    ADD CONSTRAINT census_acs_zcta_pkey PRIMARY KEY (zip);


--
-- Name: clinic_secondary_locations clinic_secondary_locations_parent_npi_address_zip_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinic_secondary_locations
    ADD CONSTRAINT clinic_secondary_locations_parent_npi_address_zip_key UNIQUE (parent_npi, address, zip);


--
-- Name: clinic_secondary_locations clinic_secondary_locations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinic_secondary_locations
    ADD CONSTRAINT clinic_secondary_locations_pkey PRIMARY KEY (id);


--
-- Name: clinician_medicare_sites clinician_medicare_sites_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinician_medicare_sites
    ADD CONSTRAINT clinician_medicare_sites_pkey PRIMARY KEY (npi, address, zip);


--
-- Name: clinician_status clinician_status_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinician_status
    ADD CONSTRAINT clinician_status_pkey PRIMARY KEY (npi);


--
-- Name: clinician_weight clinician_weight_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinician_weight
    ADD CONSTRAINT clinician_weight_pkey PRIMARY KEY (npi);


--
-- Name: clinics clinics_npi_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinics
    ADD CONSTRAINT clinics_npi_unique UNIQUE (npi);


--
-- Name: clinics clinics_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinics
    ADD CONSTRAINT clinics_pkey PRIMARY KEY (id);


--
-- Name: cms_county_utilization cms_county_utilization_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_county_utilization
    ADD CONSTRAINT cms_county_utilization_pkey PRIMARY KEY (id);


--
-- Name: cms_procedures_full cms_procedures_full_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_procedures_full
    ADD CONSTRAINT cms_procedures_full_pkey PRIMARY KEY (id);


--
-- Name: cms_provider_cache cms_provider_cache_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_provider_cache
    ADD CONSTRAINT cms_provider_cache_pkey PRIMARY KEY (npi);


--
-- Name: cms_zip_procedures cms_zip_procedures_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_zip_procedures
    ADD CONSTRAINT cms_zip_procedures_pkey PRIMARY KEY (id);


--
-- Name: county_preventable_stays county_preventable_stays_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.county_preventable_stays
    ADD CONSTRAINT county_preventable_stays_pkey PRIMARY KEY (fips);


--
-- Name: demand_log demand_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.demand_log
    ADD CONSTRAINT demand_log_pkey PRIMARY KEY (id);


--
-- Name: demographics_raw demographics_raw_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.demographics_raw
    ADD CONSTRAINT demographics_raw_pkey PRIMARY KEY (id);


--
-- Name: directory_audits directory_audits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.directory_audits
    ADD CONSTRAINT directory_audits_pkey PRIMARY KEY (id);


--
-- Name: hpsa_designations hpsa_designations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.hpsa_designations
    ADD CONSTRAINT hpsa_designations_pkey PRIMARY KEY (id);


--
-- Name: insurance_payers insurance_payers_name_state_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insurance_payers
    ADD CONSTRAINT insurance_payers_name_state_key UNIQUE (name, state);


--
-- Name: insurance_payers insurance_payers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.insurance_payers
    ADD CONSTRAINT insurance_payers_pkey PRIMARY KEY (id);


--
-- Name: leie_exclusions leie_exclusions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.leie_exclusions
    ADD CONSTRAINT leie_exclusions_pkey PRIMARY KEY (id);


--
-- Name: listing_confirmations listing_confirmations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.listing_confirmations
    ADD CONSTRAINT listing_confirmations_pkey PRIMARY KEY (listing_id);


--
-- Name: listing_counts_zip listing_counts_zip_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.listing_counts_zip
    ADD CONSTRAINT listing_counts_zip_pkey PRIMARY KEY (k);


--
-- Name: listing_events listing_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.listing_events
    ADD CONSTRAINT listing_events_pkey PRIMARY KEY (npi, day, event);


--
-- Name: listing_name_changes listing_name_changes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.listing_name_changes
    ADD CONSTRAINT listing_name_changes_pkey PRIMARY KEY (listing_id);


--
-- Name: listing_reports listing_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.listing_reports
    ADD CONSTRAINT listing_reports_pkey PRIMARY KEY (id);


--
-- Name: market_benchmarks market_benchmarks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.market_benchmarks
    ADD CONSTRAINT market_benchmarks_pkey PRIMARY KEY (kind, key);


--
-- Name: market_concentration market_concentration_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.market_concentration
    ADD CONSTRAINT market_concentration_pkey PRIMARY KEY (zip3, specialty);


--
-- Name: medicaid_procedures medicaid_procedures_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.medicaid_procedures
    ADD CONSTRAINT medicaid_procedures_pkey PRIMARY KEY (zip, specialty, code);


--
-- Name: medicare_county_enrollment medicare_county_enrollment_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.medicare_county_enrollment
    ADD CONSTRAINT medicare_county_enrollment_pkey PRIMARY KEY (fips);


--
-- Name: medicare_hospital_procedures medicare_hospital_procedures_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.medicare_hospital_procedures
    ADD CONSTRAINT medicare_hospital_procedures_pkey PRIMARY KEY (setting, ccn, code);


--
-- Name: medicare_hospitals medicare_hospitals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.medicare_hospitals
    ADD CONSTRAINT medicare_hospitals_pkey PRIMARY KEY (ccn);


--
-- Name: medicare_procedures_zip medicare_procedures_zip_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.medicare_procedures_zip
    ADD CONSTRAINT medicare_procedures_zip_pkey PRIMARY KEY (zip, specialty, hcpcs_cd);


--
-- Name: npi_activity npi_activity_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.npi_activity
    ADD CONSTRAINT npi_activity_pkey PRIMARY KEY (npi);


--
-- Name: patient_profiles patient_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_profiles
    ADD CONSTRAINT patient_profiles_pkey PRIMARY KEY (id);


--
-- Name: procedure_codes procedure_codes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.procedure_codes
    ADD CONSTRAINT procedure_codes_pkey PRIMARY KEY (code);


--
-- Name: product_events product_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_events
    ADD CONSTRAINT product_events_pkey PRIMARY KEY (day, page, kind, name);


--
-- Name: provider_individuals provider_individuals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_individuals
    ADD CONSTRAINT provider_individuals_pkey PRIMARY KEY (npi);


--
-- Name: provider_insurance provider_insurance_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_insurance
    ADD CONSTRAINT provider_insurance_pkey PRIMARY KEY (id);


--
-- Name: provider_insurance provider_insurance_provider_id_payer_name_plan_type_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_insurance
    ADD CONSTRAINT provider_insurance_provider_id_payer_name_plan_type_key UNIQUE (provider_id, payer_name, plan_type);


--
-- Name: provider_locations provider_locations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_locations
    ADD CONSTRAINT provider_locations_pkey PRIMARY KEY (id);


--
-- Name: provider_npi_insurance provider_npi_insurance_npi_id_payer_name_plan_type_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_npi_insurance
    ADD CONSTRAINT provider_npi_insurance_npi_id_payer_name_plan_type_key UNIQUE (npi_id, payer_name, plan_type);


--
-- Name: provider_npi_insurance provider_npi_insurance_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_npi_insurance
    ADD CONSTRAINT provider_npi_insurance_pkey PRIMARY KEY (id);


--
-- Name: provider_npis provider_npis_npi_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_npis
    ADD CONSTRAINT provider_npis_npi_key UNIQUE (npi);


--
-- Name: provider_npis provider_npis_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_npis
    ADD CONSTRAINT provider_npis_pkey PRIMARY KEY (id);


--
-- Name: provider_profiles provider_profiles_npi_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_profiles
    ADD CONSTRAINT provider_profiles_npi_key UNIQUE (npi);


--
-- Name: provider_profiles provider_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_profiles
    ADD CONSTRAINT provider_profiles_pkey PRIMARY KEY (id);


--
-- Name: sahie_county sahie_county_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sahie_county
    ADD CONSTRAINT sahie_county_pkey PRIMARY KEY (fips);


--
-- Name: saved_specialists saved_specialists_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.saved_specialists
    ADD CONSTRAINT saved_specialists_pkey PRIMARY KEY (account_id, npi);


--
-- Name: taxonomy_map taxonomy_map_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.taxonomy_map
    ADD CONSTRAINT taxonomy_map_pkey PRIMARY KEY (nucc_code);


--
-- Name: zip_centres zip_centres_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.zip_centres
    ADD CONSTRAINT zip_centres_pkey PRIMARY KEY (zip);


--
-- Name: zip_county_crosswalk zip_county_crosswalk_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.zip_county_crosswalk
    ADD CONSTRAINT zip_county_crosswalk_pkey PRIMARY KEY (id);


--
-- Name: zip_county_crosswalk zip_county_crosswalk_zip_fips_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.zip_county_crosswalk
    ADD CONSTRAINT zip_county_crosswalk_zip_fips_key UNIQUE (zip, fips);


--
-- Name: zip_drive_minutes zip_drive_minutes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.zip_drive_minutes
    ADD CONSTRAINT zip_drive_minutes_pkey PRIMARY KEY (from_zip, to_zip);


--
-- Name: zip_enrichment_queue zip_enrichment_queue_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.zip_enrichment_queue
    ADD CONSTRAINT zip_enrichment_queue_pkey PRIMARY KEY (zip);


--
-- Name: zip_market_scores zip_market_scores_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.zip_market_scores
    ADD CONSTRAINT zip_market_scores_pkey PRIMARY KEY (zip, specialty);


--
-- Name: zip_pop_centres zip_pop_centres_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.zip_pop_centres
    ADD CONSTRAINT zip_pop_centres_pkey PRIMARY KEY (zip);


--
-- Name: appointment_briefings_appointment_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX appointment_briefings_appointment_idx ON public.appointment_briefings USING btree (appointment_id);


--
-- Name: appointment_requests_patient_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX appointment_requests_patient_idx ON public.appointment_requests USING btree (patient_id, created_at DESC);


--
-- Name: appointment_requests_provider_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX appointment_requests_provider_idx ON public.appointment_requests USING btree (provider_id, created_at DESC);


--
-- Name: audit_findings_audit_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_findings_audit_idx ON public.audit_findings USING btree (audit_id, confidence);


--
-- Name: audit_findings_npi_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX audit_findings_npi_idx ON public.audit_findings USING btree (npi);


--
-- Name: callback_requests_account_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX callback_requests_account_idx ON public.callback_requests USING btree (account_id, created_at DESC);


--
-- Name: cdc_places_latlon_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cdc_places_latlon_idx ON public.cdc_places USING btree (lat, lon) WHERE ((lat IS NOT NULL) AND (lon IS NOT NULL));


--
-- Name: cdc_places_measure_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cdc_places_measure_idx ON public.cdc_places USING btree (measureid, zip);


--
-- Name: census_acs_zcta_state_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX census_acs_zcta_state_idx ON public.census_acs_zcta USING btree (state);


--
-- Name: clinic_secondary_locations_city_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX clinic_secondary_locations_city_idx ON public.clinic_secondary_locations USING btree (city);


--
-- Name: clinic_secondary_locations_code_geo_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX clinic_secondary_locations_code_geo_idx ON public.clinic_secondary_locations USING btree (taxonomy_code, latitude, longitude) WHERE ((latitude IS NOT NULL) AND (longitude IS NOT NULL));


--
-- Name: clinic_secondary_locations_geo_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX clinic_secondary_locations_geo_idx ON public.clinic_secondary_locations USING btree (latitude, longitude) WHERE ((latitude IS NOT NULL) AND (longitude IS NOT NULL));


--
-- Name: clinic_secondary_locations_parent_npi_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX clinic_secondary_locations_parent_npi_idx ON public.clinic_secondary_locations USING btree (parent_npi);


--
-- Name: clinic_secondary_locations_state_city_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX clinic_secondary_locations_state_city_idx ON public.clinic_secondary_locations USING btree (state, city);


--
-- Name: clinic_secondary_locations_taxonomy_code_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX clinic_secondary_locations_taxonomy_code_idx ON public.clinic_secondary_locations USING btree (taxonomy_code);


--
-- Name: clinic_secondary_locations_zip_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX clinic_secondary_locations_zip_idx ON public.clinic_secondary_locations USING btree (zip);


--
-- Name: clinics_code_geo_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX clinics_code_geo_idx ON public.clinics USING btree (taxonomy_code, latitude, longitude) WHERE ((latitude IS NOT NULL) AND (longitude IS NOT NULL));


--
-- Name: clinics_geo_code_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX clinics_geo_code_idx ON public.clinics USING btree (latitude, longitude, taxonomy_code) WHERE ((latitude IS NOT NULL) AND (longitude IS NOT NULL));


--
-- Name: clinics_name_trgm_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX clinics_name_trgm_idx ON public.clinics USING gin (name extensions.gin_trgm_ops);


--
-- Name: clinics_taxonomy_code_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX clinics_taxonomy_code_idx ON public.clinics USING btree (taxonomy_code);


--
-- Name: cms_provider_cache_fetched_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cms_provider_cache_fetched_at_idx ON public.cms_provider_cache USING btree (fetched_at);


--
-- Name: demand_log_taxonomies_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX demand_log_taxonomies_idx ON public.demand_log USING gin (taxonomies);


--
-- Name: demand_log_zip_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX demand_log_zip_created_idx ON public.demand_log USING btree (zip, created_at DESC);


--
-- Name: directory_audits_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX directory_audits_created_idx ON public.directory_audits USING btree (created_at DESC);


--
-- Name: idx_clinics_city; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinics_city ON public.clinics USING btree (city);


--
-- Name: idx_clinics_state; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinics_state ON public.clinics USING btree (state);


--
-- Name: idx_clinics_zip; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinics_zip ON public.clinics USING btree (zip);


--
-- Name: idx_cms_county_fips; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cms_county_fips ON public.cms_county_utilization USING btree (fips);


--
-- Name: idx_cpf_npi; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cpf_npi ON public.cms_procedures_full USING btree (npi);


--
-- Name: idx_cpf_specialty; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cpf_specialty ON public.cms_procedures_full USING btree (specialty);


--
-- Name: idx_cpf_zip; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cpf_zip ON public.cms_procedures_full USING btree (zip);


--
-- Name: idx_czp_zip; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_czp_zip ON public.cms_zip_procedures USING btree (zip);


--
-- Name: idx_demographics_raw_state; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_demographics_raw_state ON public.demographics_raw USING btree (state);


--
-- Name: idx_demographics_raw_zip; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_demographics_raw_zip ON public.demographics_raw USING btree (zip);


--
-- Name: idx_hpsa_county; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_hpsa_county ON public.hpsa_designations USING btree (county, state);


--
-- Name: insurance_payers_state_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX insurance_payers_state_idx ON public.insurance_payers USING btree (state) WHERE active;


--
-- Name: leie_name_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leie_name_idx ON public.leie_exclusions USING btree (last_name, first_name);


--
-- Name: leie_npi_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX leie_npi_idx ON public.leie_exclusions USING btree (npi) WHERE (npi IS NOT NULL);


--
-- Name: listing_confirmations_account_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX listing_confirmations_account_idx ON public.listing_confirmations USING btree (account_id);


--
-- Name: listing_confirmations_npi_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX listing_confirmations_npi_idx ON public.listing_confirmations USING btree (npi);


--
-- Name: listing_counts_zip_zip_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX listing_counts_zip_zip_idx ON public.listing_counts_zip USING btree (zip, k);


--
-- Name: listing_events_day_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX listing_events_day_idx ON public.listing_events USING btree (day);


--
-- Name: listing_name_changes_account_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX listing_name_changes_account_idx ON public.listing_name_changes USING btree (account_id);


--
-- Name: listing_name_changes_waiting_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX listing_name_changes_waiting_idx ON public.listing_name_changes USING btree (requested_at) WHERE (status = 'pending'::text);


--
-- Name: listing_reports_npi_created_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX listing_reports_npi_created_idx ON public.listing_reports USING btree (npi, created_at);


--
-- Name: medicare_county_enrollment_state_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX medicare_county_enrollment_state_idx ON public.medicare_county_enrollment USING btree (state);


--
-- Name: medicare_hospital_procedures_zip_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX medicare_hospital_procedures_zip_idx ON public.medicare_hospital_procedures USING btree (zip, setting);


--
-- Name: provider_hours_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX provider_hours_idx ON public.provider_profiles USING btree (((office_hours IS NOT NULL))) WHERE (office_hours IS NOT NULL);


--
-- Name: provider_individuals_affiliated_clinic_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX provider_individuals_affiliated_clinic_idx ON public.provider_individuals USING btree (affiliated_clinic_npi) WHERE (affiliated_clinic_npi IS NOT NULL);


--
-- Name: provider_individuals_city_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX provider_individuals_city_idx ON public.provider_individuals USING btree (city);


--
-- Name: provider_individuals_code_geo_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX provider_individuals_code_geo_idx ON public.provider_individuals USING btree (taxonomy_code, latitude, longitude) WHERE ((latitude IS NOT NULL) AND (longitude IS NOT NULL));


--
-- Name: provider_individuals_geo_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX provider_individuals_geo_idx ON public.provider_individuals USING btree (latitude, longitude) WHERE ((latitude IS NOT NULL) AND (longitude IS NOT NULL));


--
-- Name: provider_individuals_name_trgm_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX provider_individuals_name_trgm_idx ON public.provider_individuals USING gin (name extensions.gin_trgm_ops);


--
-- Name: provider_individuals_state_city_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX provider_individuals_state_city_idx ON public.provider_individuals USING btree (state, city);


--
-- Name: provider_individuals_taxonomy_code_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX provider_individuals_taxonomy_code_idx ON public.provider_individuals USING btree (taxonomy_code);


--
-- Name: provider_individuals_zip_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX provider_individuals_zip_idx ON public.provider_individuals USING btree (zip);


--
-- Name: provider_locations_geo_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX provider_locations_geo_idx ON public.provider_locations USING btree (latitude, longitude) WHERE ((latitude IS NOT NULL) AND (longitude IS NOT NULL));


--
-- Name: provider_locations_one_primary; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX provider_locations_one_primary ON public.provider_locations USING btree (provider_id) WHERE is_primary;


--
-- Name: provider_locations_provider_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX provider_locations_provider_idx ON public.provider_locations USING btree (provider_id);


--
-- Name: provider_locations_zip_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX provider_locations_zip_idx ON public.provider_locations USING btree (zip);


--
-- Name: provider_npis_account_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX provider_npis_account_idx ON public.provider_npis USING btree (account_id);


--
-- Name: provider_review_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX provider_review_idx ON public.provider_profiles USING btree (review_status) WHERE (review_status <> 'clear'::text);


--
-- Name: zip_county_crosswalk_fips_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX zip_county_crosswalk_fips_idx ON public.zip_county_crosswalk USING btree (fips);


--
-- Name: zip_county_crosswalk_zip_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX zip_county_crosswalk_zip_idx ON public.zip_county_crosswalk USING btree (zip);


--
-- Name: zip_drive_minutes_state_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX zip_drive_minutes_state_idx ON public.zip_drive_minutes USING btree (state);


--
-- Name: zip_enrichment_queue_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX zip_enrichment_queue_status_idx ON public.zip_enrichment_queue USING btree (status, requested_at);


--
-- Name: zip_market_scores_spec_geo; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX zip_market_scores_spec_geo ON public.zip_market_scores USING btree (specialty, lat, lng);


--
-- Name: appointment_requests trg_appointment_guard; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_appointment_guard BEFORE INSERT OR UPDATE ON public.appointment_requests FOR EACH ROW EXECUTE FUNCTION public.appointment_guard();


--
-- Name: appointment_requests trg_appointment_npi_guard; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_appointment_npi_guard BEFORE INSERT ON public.appointment_requests FOR EACH ROW EXECUTE FUNCTION public.appointment_npi_guard();


--
-- Name: provider_npis trg_npi_claimed_once; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_npi_claimed_once BEFORE INSERT OR UPDATE OF npi ON public.provider_npis FOR EACH ROW EXECUTE FUNCTION public.npi_claimed_once();


--
-- Name: provider_profiles trg_npi_claimed_once; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_npi_claimed_once BEFORE INSERT OR UPDATE OF npi ON public.provider_profiles FOR EACH ROW EXECUTE FUNCTION public.npi_claimed_once();


--
-- Name: patient_profiles trg_patient_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_patient_touch BEFORE UPDATE ON public.patient_profiles FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: provider_profiles trg_provider_name_guard; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_provider_name_guard BEFORE UPDATE ON public.provider_profiles FOR EACH ROW EXECUTE FUNCTION public.provider_name_guard();


--
-- Name: provider_npis trg_provider_npis_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_provider_npis_touch BEFORE UPDATE ON public.provider_npis FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: provider_profiles trg_provider_touch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_provider_touch BEFORE UPDATE ON public.provider_profiles FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();


--
-- Name: access_codes access_codes_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.access_codes
    ADD CONSTRAINT access_codes_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.access_requests(id);


--
-- Name: appointment_briefings appointment_briefings_appointment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointment_briefings
    ADD CONSTRAINT appointment_briefings_appointment_id_fkey FOREIGN KEY (appointment_id) REFERENCES public.appointment_requests(id) ON DELETE CASCADE;


--
-- Name: appointment_requests appointment_requests_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointment_requests
    ADD CONSTRAINT appointment_requests_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: appointment_requests appointment_requests_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.appointment_requests
    ADD CONSTRAINT appointment_requests_provider_id_fkey FOREIGN KEY (provider_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: audit_findings audit_findings_audit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_findings
    ADD CONSTRAINT audit_findings_audit_id_fkey FOREIGN KEY (audit_id) REFERENCES public.directory_audits(id) ON DELETE CASCADE;


--
-- Name: listing_confirmations listing_confirmations_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.listing_confirmations
    ADD CONSTRAINT listing_confirmations_account_id_fkey FOREIGN KEY (account_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: listing_name_changes listing_name_changes_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.listing_name_changes
    ADD CONSTRAINT listing_name_changes_account_id_fkey FOREIGN KEY (account_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: patient_profiles patient_profiles_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_profiles
    ADD CONSTRAINT patient_profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: provider_insurance provider_insurance_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_insurance
    ADD CONSTRAINT provider_insurance_provider_id_fkey FOREIGN KEY (provider_id) REFERENCES public.provider_profiles(id) ON DELETE CASCADE;


--
-- Name: provider_locations provider_locations_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_locations
    ADD CONSTRAINT provider_locations_provider_id_fkey FOREIGN KEY (provider_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: provider_npi_insurance provider_npi_insurance_npi_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_npi_insurance
    ADD CONSTRAINT provider_npi_insurance_npi_id_fkey FOREIGN KEY (npi_id) REFERENCES public.provider_npis(id) ON DELETE CASCADE;


--
-- Name: provider_npis provider_npis_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_npis
    ADD CONSTRAINT provider_npis_account_id_fkey FOREIGN KEY (account_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: provider_profiles provider_profiles_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_profiles
    ADD CONSTRAINT provider_profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: saved_specialists saved_specialists_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.saved_specialists
    ADD CONSTRAINT saved_specialists_account_id_fkey FOREIGN KEY (account_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: clinics Allow public select on clinics; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow public select on clinics" ON public.clinics FOR SELECT USING (true);


--
-- Name: demographics_raw Allow public select on demographics_raw; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow public select on demographics_raw" ON public.demographics_raw FOR SELECT USING (true);


--
-- Name: cms_county_utilization Public read access; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Public read access" ON public.cms_county_utilization FOR SELECT TO authenticated, anon USING (true);


--
-- Name: cms_procedures_full Public read access; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Public read access" ON public.cms_procedures_full FOR SELECT TO authenticated, anon USING (true);


--
-- Name: cms_zip_procedures Public read access; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Public read access" ON public.cms_zip_procedures FOR SELECT TO authenticated, anon USING (true);


--
-- Name: hpsa_designations Public read access; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Public read access" ON public.hpsa_designations FOR SELECT TO authenticated, anon USING (true);


--
-- Name: clinics Public read clinics; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Public read clinics" ON public.clinics FOR SELECT USING (true);


--
-- Name: demographics_raw Public read demographics; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Public read demographics" ON public.demographics_raw FOR SELECT USING (true);


--
-- Name: access_codes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.access_codes ENABLE ROW LEVEL SECURITY;

--
-- Name: access_e2sfca; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.access_e2sfca ENABLE ROW LEVEL SECURITY;

--
-- Name: access_e2sfca access_e2sfca_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY access_e2sfca_read ON public.access_e2sfca FOR SELECT USING (true);


--
-- Name: access_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.access_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: appointment_requests appointment parties: insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "appointment parties: insert" ON public.appointment_requests FOR INSERT WITH CHECK ((auth.uid() = patient_id));


--
-- Name: appointment_requests appointment parties: select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "appointment parties: select" ON public.appointment_requests FOR SELECT USING (((auth.uid() = patient_id) OR (auth.uid() = provider_id)));


--
-- Name: appointment_briefings appointment parties: select briefing; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "appointment parties: select briefing" ON public.appointment_briefings FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.appointment_requests ar
  WHERE ((ar.id = appointment_briefings.appointment_id) AND ((ar.patient_id = auth.uid()) OR (ar.provider_id = auth.uid()))))));


--
-- Name: appointment_requests appointment parties: update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "appointment parties: update" ON public.appointment_requests FOR UPDATE USING (((auth.uid() = patient_id) OR (auth.uid() = provider_id))) WITH CHECK (((auth.uid() = patient_id) OR (auth.uid() = provider_id)));


--
-- Name: appointment_briefings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.appointment_briefings ENABLE ROW LEVEL SECURITY;

--
-- Name: appointment_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.appointment_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: audit_findings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.audit_findings ENABLE ROW LEVEL SECURITY;

--
-- Name: audit_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

--
-- Name: callback_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.callback_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: cdc_places; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cdc_places ENABLE ROW LEVEL SECURITY;

--
-- Name: cdc_places cdc_places public read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "cdc_places public read" ON public.cdc_places FOR SELECT TO authenticated, anon USING (true);


--
-- Name: census_acs_zcta; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.census_acs_zcta ENABLE ROW LEVEL SECURITY;

--
-- Name: census_acs_zcta census_acs_zcta public read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "census_acs_zcta public read" ON public.census_acs_zcta FOR SELECT USING (true);


--
-- Name: clinic_secondary_locations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.clinic_secondary_locations ENABLE ROW LEVEL SECURITY;

--
-- Name: clinic_secondary_locations clinic_secondary_locations_public_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY clinic_secondary_locations_public_read ON public.clinic_secondary_locations FOR SELECT TO authenticated, anon USING (true);


--
-- Name: clinician_medicare_sites; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.clinician_medicare_sites ENABLE ROW LEVEL SECURITY;

--
-- Name: clinician_medicare_sites clinician_medicare_sites_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY clinician_medicare_sites_read ON public.clinician_medicare_sites FOR SELECT USING (true);


--
-- Name: clinician_status; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.clinician_status ENABLE ROW LEVEL SECURITY;

--
-- Name: clinician_status clinician_status_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY clinician_status_read ON public.clinician_status FOR SELECT USING (true);


--
-- Name: clinician_weight; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.clinician_weight ENABLE ROW LEVEL SECURITY;

--
-- Name: clinician_weight clinician_weight_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY clinician_weight_read ON public.clinician_weight FOR SELECT USING (true);


--
-- Name: clinics; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.clinics ENABLE ROW LEVEL SECURITY;

--
-- Name: cms_county_utilization; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cms_county_utilization ENABLE ROW LEVEL SECURITY;

--
-- Name: cms_procedures_full; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cms_procedures_full ENABLE ROW LEVEL SECURITY;

--
-- Name: cms_provider_cache; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cms_provider_cache ENABLE ROW LEVEL SECURITY;

--
-- Name: cms_provider_cache cms_provider_cache_public_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY cms_provider_cache_public_read ON public.cms_provider_cache FOR SELECT TO authenticated, anon USING (true);


--
-- Name: cms_zip_procedures; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cms_zip_procedures ENABLE ROW LEVEL SECURITY;

--
-- Name: county_preventable_stays; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.county_preventable_stays ENABLE ROW LEVEL SECURITY;

--
-- Name: county_preventable_stays county_preventable_stays_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY county_preventable_stays_read ON public.county_preventable_stays FOR SELECT USING (true);


--
-- Name: demand_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.demand_log ENABLE ROW LEVEL SECURITY;

--
-- Name: demographics_raw; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.demographics_raw ENABLE ROW LEVEL SECURITY;

--
-- Name: directory_audits; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.directory_audits ENABLE ROW LEVEL SECURITY;

--
-- Name: hpsa_designations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.hpsa_designations ENABLE ROW LEVEL SECURITY;

--
-- Name: insurance_payers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.insurance_payers ENABLE ROW LEVEL SECURITY;

--
-- Name: provider_insurance insurance_self_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY insurance_self_delete ON public.provider_insurance FOR DELETE USING ((provider_id = auth.uid()));


--
-- Name: provider_insurance insurance_self_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY insurance_self_insert ON public.provider_insurance FOR INSERT WITH CHECK ((provider_id = auth.uid()));


--
-- Name: leie_exclusions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.leie_exclusions ENABLE ROW LEVEL SECURITY;

--
-- Name: listing_confirmations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.listing_confirmations ENABLE ROW LEVEL SECURITY;

--
-- Name: listing_counts_zip; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.listing_counts_zip ENABLE ROW LEVEL SECURITY;

--
-- Name: listing_counts_zip listing_counts_zip_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY listing_counts_zip_read ON public.listing_counts_zip FOR SELECT USING (true);


--
-- Name: listing_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.listing_events ENABLE ROW LEVEL SECURITY;

--
-- Name: listing_name_changes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.listing_name_changes ENABLE ROW LEVEL SECURITY;

--
-- Name: listing_reports; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.listing_reports ENABLE ROW LEVEL SECURITY;

--
-- Name: market_benchmarks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.market_benchmarks ENABLE ROW LEVEL SECURITY;

--
-- Name: market_benchmarks market_benchmarks public read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "market_benchmarks public read" ON public.market_benchmarks FOR SELECT USING (true);


--
-- Name: market_concentration; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.market_concentration ENABLE ROW LEVEL SECURITY;

--
-- Name: market_concentration market_concentration_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY market_concentration_read ON public.market_concentration FOR SELECT USING (true);


--
-- Name: medicaid_procedures; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.medicaid_procedures ENABLE ROW LEVEL SECURITY;

--
-- Name: medicaid_procedures medicaid_procedures public read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "medicaid_procedures public read" ON public.medicaid_procedures FOR SELECT USING (true);


--
-- Name: medicare_county_enrollment medicare enrollment is public; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "medicare enrollment is public" ON public.medicare_county_enrollment FOR SELECT USING (true);


--
-- Name: medicare_county_enrollment; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.medicare_county_enrollment ENABLE ROW LEVEL SECURITY;

--
-- Name: medicare_hospital_procedures; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.medicare_hospital_procedures ENABLE ROW LEVEL SECURITY;

--
-- Name: medicare_hospital_procedures medicare_hospital_procedures public read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "medicare_hospital_procedures public read" ON public.medicare_hospital_procedures FOR SELECT USING (true);


--
-- Name: medicare_hospitals; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.medicare_hospitals ENABLE ROW LEVEL SECURITY;

--
-- Name: medicare_hospitals medicare_hospitals public read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "medicare_hospitals public read" ON public.medicare_hospitals FOR SELECT USING (true);


--
-- Name: medicare_procedures_zip; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.medicare_procedures_zip ENABLE ROW LEVEL SECURITY;

--
-- Name: medicare_procedures_zip medicare_procedures_zip_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY medicare_procedures_zip_read ON public.medicare_procedures_zip FOR SELECT TO authenticated, anon USING (true);


--
-- Name: npi_activity; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.npi_activity ENABLE ROW LEVEL SECURITY;

--
-- Name: provider_insurance own insurance select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "own insurance select" ON public.provider_insurance FOR SELECT USING ((auth.uid() = provider_id));


--
-- Name: provider_locations own locations delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "own locations delete" ON public.provider_locations FOR DELETE USING ((auth.uid() = provider_id));


--
-- Name: provider_locations own locations insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "own locations insert" ON public.provider_locations FOR INSERT WITH CHECK ((auth.uid() = provider_id));


--
-- Name: provider_locations own locations select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "own locations select" ON public.provider_locations FOR SELECT USING ((auth.uid() = provider_id));


--
-- Name: provider_locations own locations update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "own locations update" ON public.provider_locations FOR UPDATE USING ((auth.uid() = provider_id)) WITH CHECK ((auth.uid() = provider_id));


--
-- Name: provider_npi_insurance own npi insurance select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "own npi insurance select" ON public.provider_npi_insurance FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.provider_npis n
  WHERE ((n.id = provider_npi_insurance.npi_id) AND (n.account_id = auth.uid())))));


--
-- Name: provider_npis own npis select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "own npis select" ON public.provider_npis FOR SELECT USING ((account_id = auth.uid()));


--
-- Name: provider_profiles own profile select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "own profile select" ON public.provider_profiles FOR SELECT USING ((auth.uid() = id));


--
-- Name: patient_profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.patient_profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: patient_profiles patient_self_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY patient_self_read ON public.patient_profiles FOR SELECT USING ((id = auth.uid()));


--
-- Name: patient_profiles patient_self_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY patient_self_update ON public.patient_profiles FOR UPDATE USING ((id = auth.uid())) WITH CHECK ((id = auth.uid()));


--
-- Name: insurance_payers payers are public; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "payers are public" ON public.insurance_payers FOR SELECT USING (active);


--
-- Name: procedure_codes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.procedure_codes ENABLE ROW LEVEL SECURITY;

--
-- Name: procedure_codes procedure_codes public read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "procedure_codes public read" ON public.procedure_codes FOR SELECT USING (true);


--
-- Name: product_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.product_events ENABLE ROW LEVEL SECURITY;

--
-- Name: provider_individuals; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.provider_individuals ENABLE ROW LEVEL SECURITY;

--
-- Name: provider_individuals provider_individuals_public_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY provider_individuals_public_read ON public.provider_individuals FOR SELECT TO authenticated, anon USING (true);


--
-- Name: provider_insurance; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.provider_insurance ENABLE ROW LEVEL SECURITY;

--
-- Name: provider_locations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.provider_locations ENABLE ROW LEVEL SECURITY;

--
-- Name: provider_npi_insurance; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.provider_npi_insurance ENABLE ROW LEVEL SECURITY;

--
-- Name: provider_npis; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.provider_npis ENABLE ROW LEVEL SECURITY;

--
-- Name: provider_profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.provider_profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: provider_profiles provider_self_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY provider_self_update ON public.provider_profiles FOR UPDATE USING ((id = auth.uid())) WITH CHECK ((id = auth.uid()));


--
-- Name: sahie_county; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.sahie_county ENABLE ROW LEVEL SECURITY;

--
-- Name: sahie_county sahie_county public read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "sahie_county public read" ON public.sahie_county FOR SELECT USING (true);


--
-- Name: saved_specialists; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.saved_specialists ENABLE ROW LEVEL SECURITY;

--
-- Name: taxonomy_map; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.taxonomy_map ENABLE ROW LEVEL SECURITY;

--
-- Name: taxonomy_map taxonomy_map public read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "taxonomy_map public read" ON public.taxonomy_map FOR SELECT USING (true);


--
-- Name: zip_county_crosswalk zip county crosswalk is public; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "zip county crosswalk is public" ON public.zip_county_crosswalk FOR SELECT USING (true);


--
-- Name: zip_centres; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.zip_centres ENABLE ROW LEVEL SECURITY;

--
-- Name: zip_centres zip_centres_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY zip_centres_read ON public.zip_centres FOR SELECT USING (true);


--
-- Name: zip_county_crosswalk; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.zip_county_crosswalk ENABLE ROW LEVEL SECURITY;

--
-- Name: zip_drive_minutes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.zip_drive_minutes ENABLE ROW LEVEL SECURITY;

--
-- Name: zip_drive_minutes zip_drive_minutes_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY zip_drive_minutes_read ON public.zip_drive_minutes FOR SELECT USING (true);


--
-- Name: zip_enrichment_queue; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.zip_enrichment_queue ENABLE ROW LEVEL SECURITY;

--
-- Name: zip_market_scores; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.zip_market_scores ENABLE ROW LEVEL SECURITY;

--
-- Name: zip_market_scores zip_market_scores_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY zip_market_scores_read ON public.zip_market_scores FOR SELECT TO authenticated, anon USING (true);


--
-- Name: zip_pop_centres; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.zip_pop_centres ENABLE ROW LEVEL SECURITY;

--
-- Name: zip_pop_centres zip_pop_centres_read; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY zip_pop_centres_read ON public.zip_pop_centres FOR SELECT USING (true);


--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA public TO postgres;
GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;


--
-- Name: FUNCTION appointment_guard(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.appointment_guard() TO anon;
GRANT ALL ON FUNCTION public.appointment_guard() TO authenticated;
GRANT ALL ON FUNCTION public.appointment_guard() TO service_role;


--
-- Name: FUNCTION appointment_npi_guard(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.appointment_npi_guard() TO anon;
GRANT ALL ON FUNCTION public.appointment_npi_guard() TO authenticated;
GRANT ALL ON FUNCTION public.appointment_npi_guard() TO service_role;


--
-- Name: FUNCTION listing_events_add(p_day date, p_rows jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.listing_events_add(p_day date, p_rows jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.listing_events_add(p_day date, p_rows jsonb) TO service_role;


--
-- Name: FUNCTION npi_belongs_to(p_npi text, p_account uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.npi_belongs_to(p_npi text, p_account uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.npi_belongs_to(p_npi text, p_account uuid) TO anon;
GRANT ALL ON FUNCTION public.npi_belongs_to(p_npi text, p_account uuid) TO authenticated;
GRANT ALL ON FUNCTION public.npi_belongs_to(p_npi text, p_account uuid) TO service_role;


--
-- Name: FUNCTION npi_claimed_once(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.npi_claimed_once() TO anon;
GRANT ALL ON FUNCTION public.npi_claimed_once() TO authenticated;
GRANT ALL ON FUNCTION public.npi_claimed_once() TO service_role;


--
-- Name: FUNCTION product_events_add(p_day date, p_rows jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.product_events_add(p_day date, p_rows jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.product_events_add(p_day date, p_rows jsonb) TO service_role;


--
-- Name: FUNCTION provider_name_guard(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.provider_name_guard() TO anon;
GRANT ALL ON FUNCTION public.provider_name_guard() TO authenticated;
GRANT ALL ON FUNCTION public.provider_name_guard() TO service_role;


--
-- Name: FUNCTION touch_updated_at(); Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON FUNCTION public.touch_updated_at() TO anon;
GRANT ALL ON FUNCTION public.touch_updated_at() TO authenticated;
GRANT ALL ON FUNCTION public.touch_updated_at() TO service_role;


--
-- Name: TABLE access_codes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.access_codes TO service_role;


--
-- Name: SEQUENCE access_codes_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.access_codes_id_seq TO anon;
GRANT ALL ON SEQUENCE public.access_codes_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.access_codes_id_seq TO service_role;


--
-- Name: TABLE access_e2sfca; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.access_e2sfca TO service_role;
GRANT SELECT ON TABLE public.access_e2sfca TO anon;
GRANT SELECT ON TABLE public.access_e2sfca TO authenticated;


--
-- Name: TABLE access_requests; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.access_requests TO service_role;


--
-- Name: SEQUENCE access_requests_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.access_requests_id_seq TO anon;
GRANT ALL ON SEQUENCE public.access_requests_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.access_requests_id_seq TO service_role;


--
-- Name: TABLE appointment_briefings; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.appointment_briefings TO anon;
GRANT ALL ON TABLE public.appointment_briefings TO authenticated;
GRANT ALL ON TABLE public.appointment_briefings TO service_role;


--
-- Name: TABLE appointment_requests; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,MAINTAIN ON TABLE public.appointment_requests TO anon;
GRANT SELECT,MAINTAIN ON TABLE public.appointment_requests TO authenticated;
GRANT ALL ON TABLE public.appointment_requests TO service_role;


--
-- Name: COLUMN appointment_requests.patient_id; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(patient_id) ON TABLE public.appointment_requests TO authenticated;


--
-- Name: COLUMN appointment_requests.provider_id; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(provider_id) ON TABLE public.appointment_requests TO authenticated;


--
-- Name: COLUMN appointment_requests.status; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(status) ON TABLE public.appointment_requests TO authenticated;


--
-- Name: COLUMN appointment_requests.requested_time; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(requested_time),UPDATE(requested_time) ON TABLE public.appointment_requests TO authenticated;


--
-- Name: COLUMN appointment_requests.reason; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(reason) ON TABLE public.appointment_requests TO authenticated;


--
-- Name: COLUMN appointment_requests.updated_at; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(updated_at) ON TABLE public.appointment_requests TO authenticated;


--
-- Name: COLUMN appointment_requests.npi; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(npi) ON TABLE public.appointment_requests TO authenticated;


--
-- Name: TABLE audit_findings; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.audit_findings TO anon;
GRANT ALL ON TABLE public.audit_findings TO authenticated;
GRANT ALL ON TABLE public.audit_findings TO service_role;


--
-- Name: TABLE audit_log; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.audit_log TO anon;
GRANT ALL ON TABLE public.audit_log TO authenticated;
GRANT ALL ON TABLE public.audit_log TO service_role;


--
-- Name: SEQUENCE audit_log_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.audit_log_id_seq TO anon;
GRANT ALL ON SEQUENCE public.audit_log_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.audit_log_id_seq TO service_role;


--
-- Name: TABLE callback_requests; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.callback_requests TO service_role;


--
-- Name: TABLE cdc_places; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cdc_places TO anon;
GRANT ALL ON TABLE public.cdc_places TO authenticated;
GRANT ALL ON TABLE public.cdc_places TO service_role;


--
-- Name: TABLE census_acs_zcta; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.census_acs_zcta TO anon;
GRANT ALL ON TABLE public.census_acs_zcta TO authenticated;
GRANT ALL ON TABLE public.census_acs_zcta TO service_role;


--
-- Name: TABLE clinic_secondary_locations; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.clinic_secondary_locations TO anon;
GRANT ALL ON TABLE public.clinic_secondary_locations TO authenticated;
GRANT ALL ON TABLE public.clinic_secondary_locations TO service_role;


--
-- Name: TABLE clinician_medicare_sites; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.clinician_medicare_sites TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.clinician_medicare_sites TO authenticated;
GRANT ALL ON TABLE public.clinician_medicare_sites TO service_role;


--
-- Name: TABLE clinician_status; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.clinician_status TO service_role;
GRANT SELECT ON TABLE public.clinician_status TO anon;
GRANT SELECT ON TABLE public.clinician_status TO authenticated;


--
-- Name: TABLE clinician_weight; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.clinician_weight TO service_role;
GRANT SELECT ON TABLE public.clinician_weight TO anon;
GRANT SELECT ON TABLE public.clinician_weight TO authenticated;


--
-- Name: TABLE clinics; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.clinics TO anon;
GRANT ALL ON TABLE public.clinics TO authenticated;
GRANT ALL ON TABLE public.clinics TO service_role;


--
-- Name: SEQUENCE clinics_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.clinics_id_seq TO anon;
GRANT ALL ON SEQUENCE public.clinics_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.clinics_id_seq TO service_role;


--
-- Name: TABLE cms_county_utilization; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cms_county_utilization TO anon;
GRANT ALL ON TABLE public.cms_county_utilization TO authenticated;
GRANT ALL ON TABLE public.cms_county_utilization TO service_role;


--
-- Name: SEQUENCE cms_county_utilization_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.cms_county_utilization_id_seq TO anon;
GRANT ALL ON SEQUENCE public.cms_county_utilization_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.cms_county_utilization_id_seq TO service_role;


--
-- Name: TABLE cms_procedures_full; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cms_procedures_full TO anon;
GRANT ALL ON TABLE public.cms_procedures_full TO authenticated;
GRANT ALL ON TABLE public.cms_procedures_full TO service_role;


--
-- Name: SEQUENCE cms_procedures_full_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.cms_procedures_full_id_seq TO anon;
GRANT ALL ON SEQUENCE public.cms_procedures_full_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.cms_procedures_full_id_seq TO service_role;


--
-- Name: TABLE cms_provider_cache; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cms_provider_cache TO anon;
GRANT ALL ON TABLE public.cms_provider_cache TO authenticated;
GRANT ALL ON TABLE public.cms_provider_cache TO service_role;


--
-- Name: TABLE cms_zip_procedures; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.cms_zip_procedures TO anon;
GRANT ALL ON TABLE public.cms_zip_procedures TO authenticated;
GRANT ALL ON TABLE public.cms_zip_procedures TO service_role;


--
-- Name: SEQUENCE cms_zip_procedures_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.cms_zip_procedures_id_seq TO anon;
GRANT ALL ON SEQUENCE public.cms_zip_procedures_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.cms_zip_procedures_id_seq TO service_role;


--
-- Name: TABLE county_preventable_stays; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.county_preventable_stays TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.county_preventable_stays TO authenticated;
GRANT ALL ON TABLE public.county_preventable_stays TO service_role;


--
-- Name: TABLE demand_log; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.demand_log TO anon;
GRANT ALL ON TABLE public.demand_log TO authenticated;
GRANT ALL ON TABLE public.demand_log TO service_role;


--
-- Name: TABLE demographics_raw; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.demographics_raw TO anon;
GRANT ALL ON TABLE public.demographics_raw TO authenticated;
GRANT ALL ON TABLE public.demographics_raw TO service_role;


--
-- Name: SEQUENCE demographics_raw_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.demographics_raw_id_seq TO anon;
GRANT ALL ON SEQUENCE public.demographics_raw_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.demographics_raw_id_seq TO service_role;


--
-- Name: TABLE directory_audits; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.directory_audits TO anon;
GRANT ALL ON TABLE public.directory_audits TO authenticated;
GRANT ALL ON TABLE public.directory_audits TO service_role;


--
-- Name: TABLE hpsa_designations; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.hpsa_designations TO anon;
GRANT ALL ON TABLE public.hpsa_designations TO authenticated;
GRANT ALL ON TABLE public.hpsa_designations TO service_role;


--
-- Name: SEQUENCE hpsa_designations_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.hpsa_designations_id_seq TO anon;
GRANT ALL ON SEQUENCE public.hpsa_designations_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.hpsa_designations_id_seq TO service_role;


--
-- Name: TABLE insurance_payers; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.insurance_payers TO anon;
GRANT ALL ON TABLE public.insurance_payers TO authenticated;
GRANT ALL ON TABLE public.insurance_payers TO service_role;


--
-- Name: SEQUENCE insurance_payers_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.insurance_payers_id_seq TO anon;
GRANT ALL ON SEQUENCE public.insurance_payers_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.insurance_payers_id_seq TO service_role;


--
-- Name: TABLE leie_exclusions; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.leie_exclusions TO anon;
GRANT ALL ON TABLE public.leie_exclusions TO authenticated;
GRANT ALL ON TABLE public.leie_exclusions TO service_role;


--
-- Name: SEQUENCE leie_exclusions_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.leie_exclusions_id_seq TO anon;
GRANT ALL ON SEQUENCE public.leie_exclusions_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.leie_exclusions_id_seq TO service_role;


--
-- Name: TABLE listing_confirmations; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.listing_confirmations TO service_role;


--
-- Name: TABLE listing_counts_zip; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.listing_counts_zip TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.listing_counts_zip TO authenticated;
GRANT ALL ON TABLE public.listing_counts_zip TO service_role;


--
-- Name: TABLE listing_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.listing_events TO service_role;


--
-- Name: TABLE listing_name_changes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.listing_name_changes TO service_role;


--
-- Name: TABLE listing_reports; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.listing_reports TO service_role;


--
-- Name: SEQUENCE listing_reports_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.listing_reports_id_seq TO anon;
GRANT ALL ON SEQUENCE public.listing_reports_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.listing_reports_id_seq TO service_role;


--
-- Name: TABLE market_benchmarks; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.market_benchmarks TO anon;
GRANT ALL ON TABLE public.market_benchmarks TO authenticated;
GRANT ALL ON TABLE public.market_benchmarks TO service_role;


--
-- Name: TABLE market_concentration; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.market_concentration TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.market_concentration TO authenticated;
GRANT ALL ON TABLE public.market_concentration TO service_role;


--
-- Name: TABLE medicaid_procedures; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.medicaid_procedures TO anon;
GRANT ALL ON TABLE public.medicaid_procedures TO authenticated;
GRANT ALL ON TABLE public.medicaid_procedures TO service_role;


--
-- Name: TABLE medicare_county_enrollment; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.medicare_county_enrollment TO anon;
GRANT ALL ON TABLE public.medicare_county_enrollment TO authenticated;
GRANT ALL ON TABLE public.medicare_county_enrollment TO service_role;


--
-- Name: TABLE medicare_hospital_procedures; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.medicare_hospital_procedures TO anon;
GRANT ALL ON TABLE public.medicare_hospital_procedures TO authenticated;
GRANT ALL ON TABLE public.medicare_hospital_procedures TO service_role;


--
-- Name: TABLE medicare_hospitals; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.medicare_hospitals TO anon;
GRANT ALL ON TABLE public.medicare_hospitals TO authenticated;
GRANT ALL ON TABLE public.medicare_hospitals TO service_role;


--
-- Name: TABLE medicare_procedures_zip; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.medicare_procedures_zip TO service_role;
GRANT SELECT ON TABLE public.medicare_procedures_zip TO anon;
GRANT SELECT ON TABLE public.medicare_procedures_zip TO authenticated;


--
-- Name: TABLE npi_activity; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.npi_activity TO anon;
GRANT ALL ON TABLE public.npi_activity TO authenticated;
GRANT ALL ON TABLE public.npi_activity TO service_role;


--
-- Name: TABLE patient_profiles; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.patient_profiles TO anon;
GRANT ALL ON TABLE public.patient_profiles TO authenticated;
GRANT ALL ON TABLE public.patient_profiles TO service_role;


--
-- Name: TABLE procedure_codes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.procedure_codes TO anon;
GRANT ALL ON TABLE public.procedure_codes TO authenticated;
GRANT ALL ON TABLE public.procedure_codes TO service_role;


--
-- Name: TABLE product_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.product_events TO service_role;


--
-- Name: TABLE provider_individuals; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.provider_individuals TO anon;
GRANT ALL ON TABLE public.provider_individuals TO authenticated;
GRANT ALL ON TABLE public.provider_individuals TO service_role;


--
-- Name: TABLE provider_individuals_weighted; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.provider_individuals_weighted TO anon;
GRANT ALL ON TABLE public.provider_individuals_weighted TO authenticated;
GRANT ALL ON TABLE public.provider_individuals_weighted TO service_role;


--
-- Name: TABLE provider_insurance; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.provider_insurance TO anon;
GRANT ALL ON TABLE public.provider_insurance TO authenticated;
GRANT ALL ON TABLE public.provider_insurance TO service_role;


--
-- Name: SEQUENCE provider_insurance_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.provider_insurance_id_seq TO anon;
GRANT ALL ON SEQUENCE public.provider_insurance_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.provider_insurance_id_seq TO service_role;


--
-- Name: TABLE provider_locations; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,MAINTAIN ON TABLE public.provider_locations TO anon;
GRANT SELECT,DELETE,MAINTAIN ON TABLE public.provider_locations TO authenticated;
GRANT ALL ON TABLE public.provider_locations TO service_role;


--
-- Name: COLUMN provider_locations.provider_id; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(provider_id) ON TABLE public.provider_locations TO authenticated;


--
-- Name: COLUMN provider_locations.npi; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(npi),UPDATE(npi) ON TABLE public.provider_locations TO authenticated;


--
-- Name: COLUMN provider_locations.label; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(label),UPDATE(label) ON TABLE public.provider_locations TO authenticated;


--
-- Name: COLUMN provider_locations.address_line; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(address_line),UPDATE(address_line) ON TABLE public.provider_locations TO authenticated;


--
-- Name: COLUMN provider_locations.city; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(city),UPDATE(city) ON TABLE public.provider_locations TO authenticated;


--
-- Name: COLUMN provider_locations.state; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(state),UPDATE(state) ON TABLE public.provider_locations TO authenticated;


--
-- Name: COLUMN provider_locations.zip; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(zip),UPDATE(zip) ON TABLE public.provider_locations TO authenticated;


--
-- Name: COLUMN provider_locations.latitude; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(latitude),UPDATE(latitude) ON TABLE public.provider_locations TO authenticated;


--
-- Name: COLUMN provider_locations.longitude; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(longitude),UPDATE(longitude) ON TABLE public.provider_locations TO authenticated;


--
-- Name: COLUMN provider_locations.geocoded; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(geocoded),UPDATE(geocoded) ON TABLE public.provider_locations TO authenticated;


--
-- Name: COLUMN provider_locations.phone; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(phone),UPDATE(phone) ON TABLE public.provider_locations TO authenticated;


--
-- Name: COLUMN provider_locations.accepting_new_patients; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(accepting_new_patients),UPDATE(accepting_new_patients) ON TABLE public.provider_locations TO authenticated;


--
-- Name: COLUMN provider_locations.telehealth; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(telehealth),UPDATE(telehealth) ON TABLE public.provider_locations TO authenticated;


--
-- Name: COLUMN provider_locations.office_hours; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(office_hours),UPDATE(office_hours) ON TABLE public.provider_locations TO authenticated;


--
-- Name: COLUMN provider_locations.hours_note; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(hours_note),UPDATE(hours_note) ON TABLE public.provider_locations TO authenticated;


--
-- Name: COLUMN provider_locations.is_primary; Type: ACL; Schema: public; Owner: -
--

GRANT INSERT(is_primary),UPDATE(is_primary) ON TABLE public.provider_locations TO authenticated;


--
-- Name: COLUMN provider_locations.updated_at; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(updated_at) ON TABLE public.provider_locations TO authenticated;


--
-- Name: TABLE provider_npi_insurance; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.provider_npi_insurance TO service_role;
GRANT SELECT ON TABLE public.provider_npi_insurance TO authenticated;


--
-- Name: SEQUENCE provider_npi_insurance_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.provider_npi_insurance_id_seq TO anon;
GRANT ALL ON SEQUENCE public.provider_npi_insurance_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.provider_npi_insurance_id_seq TO service_role;


--
-- Name: TABLE provider_npis; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.provider_npis TO service_role;
GRANT SELECT ON TABLE public.provider_npis TO authenticated;


--
-- Name: TABLE provider_profiles; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,MAINTAIN ON TABLE public.provider_profiles TO anon;
GRANT SELECT,MAINTAIN ON TABLE public.provider_profiles TO authenticated;
GRANT ALL ON TABLE public.provider_profiles TO service_role;


--
-- Name: COLUMN provider_profiles.phone; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(phone) ON TABLE public.provider_profiles TO authenticated;


--
-- Name: COLUMN provider_profiles.address_line; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(address_line) ON TABLE public.provider_profiles TO authenticated;


--
-- Name: COLUMN provider_profiles.city; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(city) ON TABLE public.provider_profiles TO authenticated;


--
-- Name: COLUMN provider_profiles.state; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(state) ON TABLE public.provider_profiles TO authenticated;


--
-- Name: COLUMN provider_profiles.zip; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(zip) ON TABLE public.provider_profiles TO authenticated;


--
-- Name: COLUMN provider_profiles.accepting_new_patients; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(accepting_new_patients) ON TABLE public.provider_profiles TO authenticated;


--
-- Name: COLUMN provider_profiles.telehealth; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(telehealth) ON TABLE public.provider_profiles TO authenticated;


--
-- Name: COLUMN provider_profiles.bio; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(bio) ON TABLE public.provider_profiles TO authenticated;


--
-- Name: COLUMN provider_profiles.office_hours; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(office_hours) ON TABLE public.provider_profiles TO authenticated;


--
-- Name: COLUMN provider_profiles.appointment_minutes; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(appointment_minutes) ON TABLE public.provider_profiles TO authenticated;


--
-- Name: COLUMN provider_profiles.booking_mode; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(booking_mode) ON TABLE public.provider_profiles TO authenticated;


--
-- Name: COLUMN provider_profiles.booking_url; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(booking_url) ON TABLE public.provider_profiles TO authenticated;


--
-- Name: COLUMN provider_profiles.hours_note; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(hours_note) ON TABLE public.provider_profiles TO authenticated;


--
-- Name: TABLE sahie_county; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.sahie_county TO anon;
GRANT ALL ON TABLE public.sahie_county TO authenticated;
GRANT ALL ON TABLE public.sahie_county TO service_role;


--
-- Name: TABLE saved_specialists; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.saved_specialists TO service_role;


--
-- Name: TABLE taxonomy_map; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.taxonomy_map TO anon;
GRANT ALL ON TABLE public.taxonomy_map TO authenticated;
GRANT ALL ON TABLE public.taxonomy_map TO service_role;


--
-- Name: TABLE zip_centres; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.zip_centres TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.zip_centres TO authenticated;
GRANT ALL ON TABLE public.zip_centres TO service_role;


--
-- Name: TABLE zip_county_crosswalk; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.zip_county_crosswalk TO anon;
GRANT ALL ON TABLE public.zip_county_crosswalk TO authenticated;
GRANT ALL ON TABLE public.zip_county_crosswalk TO service_role;


--
-- Name: SEQUENCE zip_county_crosswalk_id_seq; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON SEQUENCE public.zip_county_crosswalk_id_seq TO anon;
GRANT ALL ON SEQUENCE public.zip_county_crosswalk_id_seq TO authenticated;
GRANT ALL ON SEQUENCE public.zip_county_crosswalk_id_seq TO service_role;


--
-- Name: TABLE zip_drive_minutes; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.zip_drive_minutes TO service_role;
GRANT SELECT ON TABLE public.zip_drive_minutes TO anon;
GRANT SELECT ON TABLE public.zip_drive_minutes TO authenticated;


--
-- Name: TABLE zip_enrichment_queue; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.zip_enrichment_queue TO anon;
GRANT ALL ON TABLE public.zip_enrichment_queue TO authenticated;
GRANT ALL ON TABLE public.zip_enrichment_queue TO service_role;


--
-- Name: TABLE zip_geo; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.zip_geo TO anon;
GRANT ALL ON TABLE public.zip_geo TO authenticated;
GRANT ALL ON TABLE public.zip_geo TO service_role;


--
-- Name: TABLE zip_market_scores; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.zip_market_scores TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.zip_market_scores TO authenticated;
GRANT ALL ON TABLE public.zip_market_scores TO service_role;


--
-- Name: TABLE zip_pop_centres; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.zip_pop_centres TO anon;
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE public.zip_pop_centres TO authenticated;
GRANT ALL ON TABLE public.zip_pop_centres TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- PostgreSQL database dump complete
--


