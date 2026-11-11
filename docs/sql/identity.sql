create table audit_log
(
    id              bigint unsigned auto_increment
        primary key,
    user_account_id bigint unsigned                    null,
    api_client_id   bigint unsigned                    null,
    product_id      bigint unsigned                    null,
    organisation_id bigint unsigned                    null,
    channel         varchar(20)                        null,
    action          varchar(60)                        not null,
    entity_type     varchar(40)                        null,
    entity_id       bigint unsigned                    null,
    old_values      json                               null,
    new_values      json                               null,
    ip_address      varchar(45)                        null,
    user_agent      varchar(255)                       null,
    created_at      datetime default CURRENT_TIMESTAMP not null
);

create index ix_audit_log_action
    on audit_log (action, created_at);

create index ix_audit_log_entity
    on audit_log (entity_type, entity_id);

create index ix_audit_log_organisation
    on audit_log (organisation_id, created_at);

create index ix_audit_log_user
    on audit_log (user_account_id, created_at);

create table currency
(
    id            smallint unsigned auto_increment
        primary key,
    currency_code char(3)                              not null,
    numeric_code  char(3)                              not null,
    name          varchar(60)                          not null,
    minor_units   tinyint unsigned                     not null,
    is_enabled    tinyint(1) default 0                 not null,
    is_deleted    tinyint(1) default 0                 not null,
    created_at    datetime   default CURRENT_TIMESTAMP not null,
    updated_at    datetime   default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP,
    constraint uq_currency_code
        unique (currency_code),
    constraint uq_currency_numeric
        unique (numeric_code),
    constraint ck_currency_code
        check (regexp_like(`currency_code`, _utf8mb4\'^[A-Z]{3}$\',_utf8mb4\'c\')),
	constraint ck_currency_minor_units
		check (`minor_units` <= 4),
	constraint ck_currency_numeric
		check (regexp_like(`numeric_code`,_utf8mb4\'^[0-9]{3}$\'))
);

create table country
(
    id                     smallint unsigned auto_increment
        primary key,
    country_code           char(2)                              not null,
    alpha3_code            char(3)                              not null,
    numeric_code           char(3)                              not null,
    name                   varchar(80)                          not null,
    currency_id            smallint unsigned                    not null,
    dial_code              varchar(4)                           not null,
    national_number_length tinyint unsigned                     not null,
    is_deleted             tinyint(1) default 0                 not null,
    created_at             datetime   default CURRENT_TIMESTAMP not null,
    updated_at             datetime   default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP,
    constraint uq_country_alpha3
        unique (alpha3_code),
    constraint uq_country_code
        unique (country_code),
    constraint uq_country_numeric
        unique (numeric_code),
    constraint fk_country_currency
        foreign key (currency_id) references currency (id),
    constraint ck_country_alpha3
        check (regexp_like(`alpha3_code`, _utf8mb4\'^[A-Z]{3}$\',_utf8mb4\'c\')),
	constraint ck_country_code
		check (regexp_like(`country_code`,_utf8mb4\'^[A-Z]{2}$\',_utf8mb4\'c\')),
	constraint ck_country_dial_code
		check (regexp_like(`dial_code`,_utf8mb4\'^[1-9][0-9]{0,3}$\')),
	constraint ck_country_number_length
		check (`national_number_length` between 4 and 12),
	constraint ck_country_numeric
		check (regexp_like(`numeric_code`,_utf8mb4\'^[0-9]{3}$\'))
);

create table organisation
(
    id                  bigint unsigned auto_increment
        primary key,
    legal_name          varchar(150)                          not null,
    trading_name        varchar(150)                          not null,
    organisation_type   varchar(30)                           not null,
    registration_number varchar(40)                           null,
    tax_number          varchar(20)                           null,
    email               varchar(254)                          null,
    phone_number        varchar(15)                           null,
    website             varchar(255)                          null,
    country_id          smallint unsigned                     not null,
    status              varchar(30) default 'PENDING'         not null,
    status_description  varchar(255)                          null,
    is_deleted          tinyint(1)  default 0                 not null,
    created_at          datetime    default CURRENT_TIMESTAMP not null,
    updated_at          datetime    default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP,
    constraint uq_organisation_registration
        unique (country_id, registration_number),
    constraint fk_organisation_country
        foreign key (country_id) references country (id)
);

create table api_client
(
    id                       bigint unsigned auto_increment
        primary key,
    client_type              varchar(20)                            not null,
    organisation_id          bigint unsigned                        null,
    name                     varchar(100)                           not null,
    environment              varchar(10)  default 'LIVE'            not null,
    client_id                varchar(80)                            not null,
    client_secret_hash       varchar(255)                           null,
    client_key_hash          varchar(255)                           null,
    allowed_ips              json                                   null,
    access_token_ttl_seconds int unsigned default '3600'            not null,
    status                   varchar(30)  default 'ACTIVE'          not null,
    status_description       varchar(255)                           null,
    is_deleted               tinyint(1)   default 0                 not null,
    created_at               datetime     default CURRENT_TIMESTAMP not null,
    updated_at               datetime     default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP,
    constraint uq_api_client_client_id
        unique (client_id),
    constraint fk_api_client_organisation
        foreign key (organisation_id) references organisation (id)
);

create index ix_api_client_organisation
    on api_client (organisation_id);

create table organisation_address
(
    id              bigint unsigned auto_increment
        primary key,
    organisation_id bigint unsigned                      not null,
    address_type    varchar(20)                          not null,
    address_line1   varchar(150)                         not null,
    address_line2   varchar(150)                         null,
    city            varchar(80)                          not null,
    region          varchar(80)                          null,
    postal_code     varchar(20)                          null,
    country_id      smallint unsigned                    not null,
    is_deleted      tinyint(1) default 0                 not null,
    created_at      datetime   default CURRENT_TIMESTAMP not null,
    updated_at      datetime   default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP,
    constraint uq_organisation_address
        unique (organisation_id, address_type),
    constraint fk_organisation_address_country
        foreign key (country_id) references country (id),
    constraint fk_organisation_address_organisation
        foreign key (organisation_id) references organisation (id)
);

create table outbox_event
(
    id                 bigint unsigned auto_increment
        primary key,
    event_type         varchar(80)                           not null,
    entity_type        varchar(40)                           not null,
    entity_id          bigint unsigned                       not null,
    payload            json                                  not null,
    published_at       datetime                              null,
    status             varchar(30) default 'PENDING'         not null,
    status_description varchar(255)                          null,
    is_deleted         tinyint(1)  default 0                 not null,
    created_at         datetime    default CURRENT_TIMESTAMP not null,
    updated_at         datetime    default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP
);

create index ix_outbox_event_status
    on outbox_event (status, id);

create table permission
(
    id          bigint unsigned auto_increment
        primary key,
    code        varchar(80)                          not null,
    name        varchar(120)                         not null,
    description varchar(255)                         null,
    is_deleted  tinyint(1) default 0                 not null,
    created_at  datetime   default CURRENT_TIMESTAMP not null,
    updated_at  datetime   default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP,
    constraint uq_permission_code
        unique (code)
);

create table person
(
    id                       bigint unsigned auto_increment
        primary key,
    first_name               varchar(80)              not null,
    middle_name              varchar(80)              null,
    last_name                varchar(80)              not null,
    date_of_birth            date                     null,
    gender                   varchar(20)              null,
    id_type                  varchar(30)              null,
    id_number                varchar(30)              null,
    id_country_code          char(2)                  null,
    id_country_id            smallint unsigned        null,
    phone_number             varchar(15)              null,
    email                    varchar(254)             null,
    is_deleted               tinyint(1)  default 0    not null,
    is_email_verified        tinyint(1)  default 0    not null,
    is_phone_number_verified tinyint(1)  default 0    not null,
    preferred_language       varchar(10) default 'en' not null,
    constraint uq_person_email
        unique (email),
    constraint uq_person_id_document
        unique (id_country_code, id_type, id_number),
    constraint uq_person_phone
        unique (phone_number),
    constraint fk_person_id_country
        foreign key (id_country_id) references country (id)
);

create table kyc_document
(
    id                 bigint unsigned auto_increment
        primary key,
    person_id          bigint unsigned                       null,
    organisation_id    bigint unsigned                       null,
    document_type      varchar(40)                           not null,
    document_number    varchar(40)                           null,
    file_url           varchar(500)                          not null,
    mime_type          varchar(80)                           not null,
    file_size_bytes    int unsigned                          not null,
    reviewed_at        datetime                              null,
    status             varchar(30) default 'UPLOADED'        not null,
    status_description varchar(255)                          null,
    is_deleted         tinyint(1)  default 0                 not null,
    created_at         datetime    default CURRENT_TIMESTAMP not null,
    updated_at         datetime    default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP,
    constraint uq_kyc_document_file
        unique (file_url),
    constraint fk_kyc_document_organisation
        foreign key (organisation_id) references organisation (id),
    constraint fk_kyc_document_person
        foreign key (person_id) references person (id),
    constraint ck_kyc_document_owner
        check ((`person_id` is null) <> (`organisation_id` is null))
);

create table kyc_check
(
    id              bigint unsigned auto_increment
        primary key,
    kyc_document_id bigint unsigned                      null,
    person_id       bigint unsigned                      null,
    organisation_id bigint unsigned                      null,
    check_type      varchar(40)                          not null,
    provider        varchar(40)                          not null,
    result          varchar(20)                          not null,
    is_deleted      tinyint(1) default 0                 not null,
    created_at      datetime   default CURRENT_TIMESTAMP not null,
    updated_at      datetime   default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP,
    constraint fk_kyc_check_document
        foreign key (kyc_document_id) references kyc_document (id),
    constraint fk_kyc_check_organisation
        foreign key (organisation_id) references organisation (id),
    constraint fk_kyc_check_person
        foreign key (person_id) references person (id),
    constraint ck_kyc_check_subject
        check ((((`kyc_document_id` is not null) + (`person_id` is not null)) + (`organisation_id` is not null)) = 1)
);

create index ix_kyc_check_document
    on kyc_check (kyc_document_id);

create index ix_kyc_check_organisation
    on kyc_check (organisation_id, check_type);

create index ix_kyc_check_person
    on kyc_check (person_id, check_type);

create index ix_kyc_document_organisation
    on kyc_document (organisation_id);

create index ix_kyc_document_person
    on kyc_document (person_id);

create table organisation_person
(
    id              bigint unsigned auto_increment
        primary key,
    organisation_id bigint unsigned                      not null,
    person_id       bigint unsigned                      not null,
    relationship    varchar(30)                          not null,
    position_title  varchar(80)                          null,
    is_deleted      tinyint(1) default 0                 not null,
    created_at      datetime   default CURRENT_TIMESTAMP not null,
    updated_at      datetime   default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP,
    constraint uq_organisation_person
        unique (organisation_id, person_id, relationship),
    constraint fk_organisation_person_organisation
        foreign key (organisation_id) references organisation (id),
    constraint fk_organisation_person_person
        foreign key (person_id) references person (id)
);

create index ix_person_name
    on person (last_name, first_name);

create table person_address
(
    id            bigint unsigned auto_increment
        primary key,
    person_id     bigint unsigned                      not null,
    address_type  varchar(20)                          not null,
    address_line1 varchar(150)                         not null,
    address_line2 varchar(150)                         null,
    city          varchar(80)                          not null,
    region        varchar(80)                          null,
    postal_code   varchar(20)                          null,
    country_id    smallint unsigned                    not null,
    is_deleted    tinyint(1) default 0                 not null,
    created_at    datetime   default CURRENT_TIMESTAMP not null,
    updated_at    datetime   default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP,
    constraint uq_person_address
        unique (person_id, address_type),
    constraint fk_person_address_country
        foreign key (country_id) references country (id),
    constraint fk_person_address_person
        foreign key (person_id) references person (id)
);

create table product
(
    id                 bigint unsigned auto_increment
        primary key,
    code               varchar(30)                           not null,
    name               varchar(100)                          not null,
    description        varchar(255)                          null,
    legal_entity_name  varchar(150)                          null,
    status             varchar(30) default 'ACTIVE'          not null,
    status_description varchar(255)                          null,
    is_deleted         tinyint(1)  default 0                 not null,
    created_at         datetime    default CURRENT_TIMESTAMP not null,
    updated_at         datetime    default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP,
    constraint uq_product_code
        unique (code)
);

create table organisation_product
(
    id                 bigint unsigned auto_increment
        primary key,
    organisation_id    bigint unsigned                       not null,
    product_id         bigint unsigned                       not null,
    product_role       varchar(30)                           not null,
    status             varchar(30) default 'PENDING'         not null,
    status_description varchar(255)                          null,
    is_deleted         tinyint(1)  default 0                 not null,
    created_at         datetime    default CURRENT_TIMESTAMP not null,
    updated_at         datetime    default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP,
    constraint uq_organisation_product
        unique (organisation_id, product_id),
    constraint fk_organisation_product_organisation
        foreign key (organisation_id) references organisation (id),
    constraint fk_organisation_product_product
        foreign key (product_id) references product (id)
);

create table role
(
    id          bigint unsigned auto_increment
        primary key,
    code        varchar(60)                          not null,
    name        varchar(120)                         not null,
    description varchar(255)                         null,
    is_deleted  tinyint(1) default 0                 not null,
    created_at  datetime   default CURRENT_TIMESTAMP not null,
    updated_at  datetime   default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP,
    constraint uq_role_code
        unique (code)
);

create table role_permission
(
    id            bigint unsigned auto_increment
        primary key,
    role_id       bigint unsigned                      not null,
    permission_id bigint unsigned                      not null,
    is_deleted    tinyint(1) default 0                 not null,
    created_at    datetime   default CURRENT_TIMESTAMP not null,
    updated_at    datetime   default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP,
    constraint uq_role_permission
        unique (role_id, permission_id),
    constraint fk_role_permission_permission
        foreign key (permission_id) references permission (id),
    constraint fk_role_permission_role
        foreign key (role_id) references role (id)
);

create table user_account
(
    id                       bigint unsigned auto_increment
        primary key,
    user_type                varchar(30)                           not null,
    person_id                bigint unsigned                       not null,
    username                 varchar(60)                           null,
    password_hash            varchar(255)                          null,
    pin_hash                 varchar(255)                          null,
    password_change_required tinyint(1)  default 0                 not null,
    mfa_enabled              tinyint(1)  default 0                 not null,
    mfa_secret               varbinary(255)                        null,
    status                   varchar(30) default 'PENDING'         not null,
    status_description       varchar(255)                          null,
    is_deleted               tinyint(1)  default 0                 not null,
    created_at               datetime    default CURRENT_TIMESTAMP not null,
    updated_at               datetime    default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP,
    constraint uq_user_account_person
        unique (user_type, person_id),
    constraint uq_user_account_username
        unique (username),
    constraint fk_user_account_person
        foreign key (person_id) references person (id)
);

create table consent
(
    id               bigint unsigned auto_increment
        primary key,
    user_account_id  bigint unsigned                      not null,
    product_id       bigint unsigned                      not null,
    consent_type     varchar(40)                          not null,
    document_version varchar(20)                          not null,
    channel          varchar(20)                          not null,
    withdrawn_at     datetime                             null,
    is_deleted       tinyint(1) default 0                 not null,
    created_at       datetime   default CURRENT_TIMESTAMP not null,
    updated_at       datetime   default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP,
    constraint uq_consent
        unique (user_account_id, product_id, consent_type, document_version),
    constraint fk_consent_product
        foreign key (product_id) references product (id),
    constraint fk_consent_user
        foreign key (user_account_id) references user_account (id)
);

create table customer_product
(
    id                 bigint unsigned auto_increment
        primary key,
    user_account_id    bigint unsigned                       not null,
    product_id         bigint unsigned                       not null,
    onboarding_channel varchar(20)                           not null,
    status             varchar(30) default 'PENDING'         not null,
    status_description varchar(255)                          null,
    is_deleted         tinyint(1)  default 0                 not null,
    created_at         datetime    default CURRENT_TIMESTAMP not null,
    updated_at         datetime    default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP,
    constraint uq_customer_product
        unique (user_account_id, product_id),
    constraint uq_customer_product_number
        unique (product_id),
    constraint fk_customer_product_product
        foreign key (product_id) references product (id),
    constraint fk_customer_product_user
        foreign key (user_account_id) references user_account (id)
);

create table organisation_user
(
    id                 bigint unsigned auto_increment
        primary key,
    organisation_id    bigint unsigned                       not null,
    user_account_id    bigint unsigned                       not null,
    job_title          varchar(80)                           null,
    status             varchar(30) default 'INVITED'         not null,
    status_description varchar(255)                          null,
    is_deleted         tinyint(1)  default 0                 not null,
    created_at         datetime    default CURRENT_TIMESTAMP not null,
    updated_at         datetime    default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP,
    constraint uq_organisation_user
        unique (organisation_id, user_account_id),
    constraint fk_organisation_user_organisation
        foreign key (organisation_id) references organisation (id),
    constraint fk_organisation_user_user
        foreign key (user_account_id) references user_account (id)
);

create index ix_organisation_user_user
    on organisation_user (user_account_id);

create table role_assignment
(
    id              bigint unsigned auto_increment
        primary key,
    role_id         bigint unsigned                      not null,
    user_account_id bigint unsigned                      null,
    api_client_id   bigint unsigned                      null,
    is_deleted      tinyint(1) default 0                 not null,
    created_at      datetime   default CURRENT_TIMESTAMP not null,
    updated_at      datetime   default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP,
    constraint fk_role_assignment_client
        foreign key (api_client_id) references api_client (id),
    constraint fk_role_assignment_role
        foreign key (role_id) references role (id),
    constraint fk_role_assignment_user
        foreign key (user_account_id) references user_account (id)
);

create index ix_role_assignment_client
    on role_assignment (api_client_id);

create index ix_role_assignment_user
    on role_assignment (user_account_id);

create table user_channel_access
(
    id                 bigint unsigned auto_increment
        primary key,
    user_account_id    bigint unsigned                       not null,
    channel            varchar(20)                           not null,
    status             varchar(30) default 'ACTIVE'          not null,
    status_description varchar(255)                          null,
    is_deleted         tinyint(1)  default 0                 not null,
    created_at         datetime    default CURRENT_TIMESTAMP not null,
    updated_at         datetime    default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP,
    constraint uq_user_channel_access
        unique (user_account_id, channel),
    constraint fk_user_channel_access_user
        foreign key (user_account_id) references user_account (id)
);

create table user_device
(
    id                 bigint unsigned auto_increment
        primary key,
    user_account_id    bigint unsigned                       not null,
    device_identifier  varchar(128)                          not null,
    platform           varchar(20)                           not null,
    device_name        varchar(80)                           null,
    app_version        varchar(20)                           null,
    push_token         varchar(512)                          null,
    is_trusted         tinyint(1)  default 0                 not null,
    last_seen_at       datetime                              null,
    status             varchar(30) default 'ACTIVE'          not null,
    status_description varchar(255)                          null,
    is_deleted         tinyint(1)  default 0                 not null,
    created_at         datetime    default CURRENT_TIMESTAMP not null,
    updated_at         datetime    default CURRENT_TIMESTAMP not null on update CURRENT_TIMESTAMP,
    constraint uq_user_device
        unique (user_account_id, device_identifier),
    constraint fk_user_device_user
        foreign key (user_account_id) references user_account (id)
);

