-- Reference data from the project plan, so every environment has the same
-- lists. Ministers are not seeded: they are added in /admin/ministers from the
-- official cabinet notification, each portfolio with its source link (the plan
-- forbids guessing them).
--
-- Malayalam category names other than the four in the plan (അഴിമതി,
-- സ്വജനപക്ഷപാതം, ധൂർത്ത്, കടം) are working translations to be checked by a
-- native reader; they can be edited in the categories table.

INSERT INTO districts (id, slug, name_en, name_ml, sort_order) VALUES
  (1,  'thiruvananthapuram', 'Thiruvananthapuram', 'തിരുവനന്തപുരം', 1),
  (2,  'kollam',             'Kollam',             'കൊല്ലം',          2),
  (3,  'pathanamthitta',     'Pathanamthitta',     'പത്തനംതിട്ട',     3),
  (4,  'alappuzha',          'Alappuzha',          'ആലപ്പുഴ',         4),
  (5,  'kottayam',           'Kottayam',           'കോട്ടയം',         5),
  (6,  'idukki',             'Idukki',             'ഇടുക്കി',         6),
  (7,  'ernakulam',          'Ernakulam',          'എറണാകുളം',        7),
  (8,  'thrissur',           'Thrissur',           'തൃശ്ശൂർ',          8),
  (9,  'palakkad',           'Palakkad',           'പാലക്കാട്',        9),
  (10, 'malappuram',         'Malappuram',         'മലപ്പുറം',        10),
  (11, 'kozhikode',          'Kozhikode',          'കോഴിക്കോട്',      11),
  (12, 'wayanad',            'Wayanad',            'വയനാട്',          12),
  (13, 'kannur',             'Kannur',             'കണ്ണൂർ',           13),
  (14, 'kasaragod',          'Kasaragod',          'കാസർകോട്',        14);

INSERT INTO department_groups (id, slug, name_en, sort_order) VALUES
  (1,  'education',               'Education',                        1),
  (2,  'jobs-employment',         'Jobs and employment',              2),
  (3,  'health',                  'Health',                           3),
  (4,  'agriculture-allied',      'Agriculture and allied',           4),
  (5,  'food-consumers',          'Food and consumers',               5),
  (6,  'welfare-social-justice',  'Welfare and social justice',       6),
  (7,  'local-governance-housing','Local governance and housing',     7),
  (8,  'infrastructure-utilities','Infrastructure and utilities',     8),
  (9,  'economy-industry-tourism','Economy, industry and tourism',    9),
  (10, 'finance-revenue',         'Finance and revenue',              10),
  (11, 'law-order-justice',       'Law, order and justice',           11),
  (12, 'environment-disasters',   'Environment and disasters',        12),
  (13, 'culture-sports-information','Culture, sports and information',13),
  (14, 'core-administration',     'Core administration',              14),
  (15, 'democracy',               'Democracy',                        15);

INSERT INTO departments (id, slug, name_en, group_id, sort_order) VALUES
  (1,  'general-education',                     'General Education',                                1,  1),
  (2,  'higher-education',                      'Higher Education',                                 1,  2),
  (3,  'labour-skills',                         'Labour and Skills',                                2,  3),
  (4,  'personnel-administrative-reforms',      'Personnel and Administrative Reforms',             2,  4),
  (5,  'electronics-it',                        'Electronics and IT',                               2,  5),
  (6,  'norka',                                 'NORKA',                                            2,  6),
  (7,  'health-family-welfare',                 'Health and Family Welfare',                        3,  7),
  (8,  'ayush',                                 'AYUSH',                                            3,  8),
  (9,  'agriculture',                           'Agriculture Development and Farmers Welfare',      4,  9),
  (10, 'animal-husbandry',                      'Animal Husbandry',                                 4,  10),
  (11, 'dairy-development',                     'Dairy Development',                                4,  11),
  (12, 'fisheries-ports',                       'Fisheries and Ports',                              4,  12),
  (13, 'food-civil-supplies',                   'Food and Civil Supplies',                          5,  13),
  (14, 'consumer-affairs',                      'Consumer Affairs',                                 5,  14),
  (15, 'social-justice',                        'Social Justice',                                   6,  15),
  (16, 'women-child-development',               'Women and Child Development',                      6,  16),
  (17, 'senior-citizens-welfare',               'Senior Citizens Welfare',                          6,  17),
  (18, 'sc-st-development',                     'SC/ST Development',                                6,  18),
  (19, 'backward-communities-development',      'Backward Communities Development',                 6,  19),
  (20, 'minority-welfare',                      'Minority Welfare',                                 6,  20),
  (21, 'sainik-welfare',                        'Sainik Welfare',                                   6,  21),
  (22, 'local-self-government',                 'Local Self Government',                            7,  22),
  (23, 'housing',                               'Housing',                                          7,  23),
  (24, 'public-works',                          'Public Works',                                     8,  24),
  (25, 'power',                                 'Power',                                            8,  25),
  (26, 'water-resources',                       'Water Resources',                                  8,  26),
  (27, 'transport',                             'Transport',                                        8,  27),
  (28, 'coastal-shipping-inland-navigation',    'Coastal Shipping and Inland Navigation',           8,  28),
  (29, 'industries-commerce',                   'Industries and Commerce',                          9,  29),
  (30, 'tourism',                               'Tourism',                                          9,  30),
  (31, 'co-operation',                          'Co-operation',                                     9,  31),
  (32, 'science-technology',                    'Science and Technology',                           9,  32),
  (33, 'finance',                               'Finance',                                          10, 33),
  (34, 'taxes',                                 'Taxes',                                            10, 34),
  (35, 'revenue',                               'Revenue',                                          10, 35),
  (36, 'planning-economic-affairs',             'Planning and Economic Affairs',                    10, 36),
  (37, 'programme-implementation',              'Programme Implementation, Evaluation and Monitoring', 10, 37),
  (38, 'public-procurement-advisory',           'Public Procurement Advisory',                      10, 38),
  (39, 'home',                                  'Home',                                             11, 39),
  (40, 'vigilance',                             'Vigilance',                                        11, 40),
  (41, 'law',                                   'Law',                                              11, 41),
  (42, 'environment',                           'Environment',                                      12, 42),
  (43, 'forests-wildlife',                      'Forests and Wildlife',                             12, 43),
  (44, 'disaster-management',                   'Disaster Management',                              12, 44),
  (45, 'cultural-affairs',                      'Cultural Affairs',                                 13, 45),
  (46, 'sports-youth-affairs',                  'Sports and Youth Affairs',                         13, 46),
  (47, 'information-public-relations',          'Information and Public Relations',                 13, 47),
  (48, 'general-administration',                'General Administration',                           14, 48),
  (49, 'parliamentary-affairs',                 'Parliamentary Affairs',                            14, 49),
  (50, 'election',                              'Election',                                         15, 50);

-- Agencies named in the plan and its news research so far.
INSERT INTO agencies (slug, name_en, short_name, department_id) VALUES
  ('kseb',                'Kerala State Electricity Board',            'KSEB',      25),
  ('ksrtc',               'Kerala State Road Transport Corporation',   'KSRTC',     27),
  ('kerala-water-authority','Kerala Water Authority',                  'KWA',       26),
  ('supplyco',            'Kerala State Civil Supplies Corporation',   'Supplyco',  13),
  ('kerala-state-food-commission','Kerala State Food Commission',       NULL,        13),
  ('kiifb',               'Kerala Infrastructure Investment Fund Board','KIIFB',    33),
  ('kmscl',               'Kerala Medical Services Corporation',       'KMSCL',     7),
  ('dhs',                 'Directorate of Health Services',            'DHS',       7),
  ('kerala-psc',          'Kerala Public Service Commission',          'Kerala PSC',4),
  ('life-mission',        'LIFE Mission',                              NULL,        22);

INSERT INTO inclusion_rules (key, sort_order, title_en, description_en) VALUES
  ('service_failed',     1, 'Service failed or denied',     'A public service people are entitled to failed, was denied or was unreasonably delayed.'),
  ('money_lost',         2, 'Public money lost or misused', 'Loss, waste, fraud or corruption involving public funds or public bodies.'),
  ('legal_duty',         3, 'Legal duty not met',           'The government or its agencies failed a duty under law, a court order or an official standard.'),
  ('promise',            4, 'Promise not delivered',        'A stated government commitment (manifesto, budget, official announcement) missed its deadline or was dropped.'),
  ('harm_from_decision', 5, 'Harm from a decision or neglect', 'People were harmed by a government decision, or by a known risk the government didn''t act on.'),
  ('unfair_favour',      6, 'Unfair favour',                'An appointment, contract, land, funds, posting or exemption given to someone linked to the ruling front, a minister or a senior official, outside a fair or normal process.'),
  ('wasteful_spending',  7, 'Wasteful spending',            'Public money spent on luxury or non-essential items for ministers, the CM or officials (helicopter hire, new cars, residence renovation, hospitality bills, publicity events).');

INSERT INTO categories (slug, name_en, name_ml, color_token, icon, sort_order, extra_fields) VALUES
  ('corruption', 'Corruption', 'അഴിമതി', 'chart-1', 'RiHandCoinLine', 1, '[
    {"key":"case_stage","label":"Case stage","type":"select","options":[
      {"value":"allegation","label":"Allegation reported"},
      {"value":"inquiry","label":"Complaint or Vigilance inquiry"},
      {"value":"fir","label":"FIR registered"},
      {"value":"chargesheet","label":"Chargesheet filed"},
      {"value":"closed","label":"Convicted, acquitted or closed"}]},
    {"key":"rupees_involved","label":"Amount involved","type":"rupees"},
    {"key":"investigating_agency","label":"Investigating agency","type":"select","options":[
      {"value":"vigilance","label":"Vigilance"},
      {"value":"police","label":"Police"},
      {"value":"lokayukta","label":"Lokayukta"},
      {"value":"cbi","label":"CBI"},
      {"value":"ed","label":"ED"},
      {"value":"other","label":"Other"}]},
    {"key":"officials_named","label":"Public servants named","type":"textarea","hint":"Only as the outlet named them, by post where possible. Accused or alleged until a court decides."}
  ]'),
  ('favouritism-nepotism', 'Favouritism & Nepotism', 'സ്വജനപക്ഷപാതം', 'chart-2', 'RiUserStarLine', 2, '[
    {"key":"favour_type","label":"Favour type","type":"select","options":[
      {"value":"job_appointment","label":"Job appointment (backdoor appointment)"},
      {"value":"contract","label":"Contract"},
      {"value":"land","label":"Land"},
      {"value":"funds","label":"Funds"},
      {"value":"transfer_posting","label":"Transfer or posting"},
      {"value":"case_withdrawn","label":"Case withdrawn"},
      {"value":"rule_exemption","label":"Rule exemption"}]},
    {"key":"beneficiary_link","label":"Beneficiary''s link","type":"select","options":[
      {"value":"relative","label":"Relative of a minister or leader"},
      {"value":"party_office_bearer","label":"Party office-bearer"},
      {"value":"associate","label":"Associate"}]},
    {"key":"rupees_value","label":"Value","type":"rupees"},
    {"key":"rule_bypassed","label":"Rule or process bypassed","type":"text"},
    {"key":"granted_by","label":"Granted by","type":"text"},
    {"key":"post_and_organisation","label":"Post and organisation","type":"text","showWhen":{"field":"favour_type","equals":"job_appointment"}},
    {"key":"appointment_route","label":"Appointment route","type":"select","showWhen":{"field":"favour_type","equals":"job_appointment"},"options":[
      {"value":"contract","label":"Contract"},
      {"value":"temporary","label":"Temporary"},
      {"value":"daily_wage","label":"Daily wage"},
      {"value":"deputation","label":"Deputation"},
      {"value":"re_employment","label":"Re-employment"},
      {"value":"other","label":"Other"}]},
    {"key":"salary","label":"Salary or honorarium (as reported)","type":"text","showWhen":{"field":"favour_type","equals":"job_appointment"}},
    {"key":"psc_rank_list_existed","label":"PSC rank list existed for the post","type":"select","showWhen":{"field":"favour_type","equals":"job_appointment"},"options":[
      {"value":"yes","label":"Yes"},
      {"value":"no","label":"No"},
      {"value":"unknown","label":"Not reported"}]},
    {"key":"order_number","label":"Order number","type":"text","showWhen":{"field":"favour_type","equals":"job_appointment"}},
    {"key":"order_date","label":"Order date","type":"date","showWhen":{"field":"favour_type","equals":"job_appointment"}},
    {"key":"approved_by","label":"Approved by","type":"text","showWhen":{"field":"favour_type","equals":"job_appointment"}}
  ]'),
  ('wasteful-spending', 'Wasteful Spending', 'ധൂർത്ത്', 'chart-3', 'RiMoneyRupeeCircleLine', 3, '[
    {"key":"item","label":"Item","type":"select","options":[
      {"value":"helicopter_hire","label":"Helicopter hire"},
      {"value":"new_vehicles","label":"New vehicles"},
      {"value":"residence_renovation","label":"Residence renovation"},
      {"value":"travel","label":"Travel"},
      {"value":"hospitality","label":"Hospitality"},
      {"value":"events_ads","label":"Events and ads"},
      {"value":"other","label":"Other"}]},
    {"key":"rupees_spent","label":"Amount spent","type":"rupees"},
    {"key":"sanction_order_number","label":"Sanction order number","type":"text"},
    {"key":"sanction_order_date","label":"Sanction order date","type":"date"},
    {"key":"approved_by","label":"Approved by","type":"text"},
    {"key":"beneficiary_office","label":"Beneficiary office","type":"select","options":[
      {"value":"cm","label":"Chief Minister"},
      {"value":"minister","label":"Minister"},
      {"value":"officials","label":"Officials"}]}
  ]'),
  ('debt-state-finances', 'Debt & State Finances', 'കടം', 'chart-4', 'RiBankLine', 4, '[
    {"key":"fiscal_figure","label":"Fiscal figure","type":"text"},
    {"key":"document_source","label":"Document source","type":"url"},
    {"key":"publisher","label":"Publisher of the figure","type":"text"}
  ]'),
  ('health', 'Health', 'ആരോഗ്യം', 'chart-5', 'RiHospitalLine', 5, '[
    {"key":"treatment_type","label":"Treatment type","type":"text"}
  ]'),
  ('education', 'Education', 'വിദ്യാഭ്യാസം', 'chart-1', 'RiGraduationCapLine', 6, '[]'),
  ('jobs', 'Jobs', 'തൊഴിൽ', 'chart-2', 'RiBriefcaseLine', 7, '[
    {"key":"psc_rank_list_number","label":"PSC rank list number","type":"text"},
    {"key":"rank_list_expiry","label":"Rank list expiry","type":"date"},
    {"key":"vacancies_reported","label":"Vacancies reported","type":"number"}
  ]'),
  ('welfare', 'Welfare', 'ക്ഷേമം', 'chart-3', 'RiHandHeartLine', 8, '[]'),
  ('food-rations', 'Food & Rations', 'ഭക്ഷ്യവും റേഷനും', 'chart-4', 'RiShoppingBasketLine', 9, '[]'),
  ('local-self-government', 'Local Self Government', 'തദ്ദേശ സ്വയംഭരണം', 'chart-5', 'RiGovernmentLine', 10, '[]'),
  ('roads-transport', 'Roads & Transport', 'റോഡും ഗതാഗതവും', 'chart-1', 'RiBusLine', 11, '[]'),
  ('power-water', 'Power & Water', 'വൈദ്യുതിയും കുടിവെള്ളവും', 'chart-2', 'RiFlashlightLine', 12, '[]'),
  ('law-order', 'Law & Order', 'ക്രമസമാധാനം', 'chart-3', 'RiScales3Line', 13, '[]'),
  ('environment-disasters', 'Environment & Disasters', 'പരിസ്ഥിതിയും ദുരന്തങ്ങളും', 'chart-4', 'RiLeafLine', 14, '[]'),
  ('agriculture-fisheries', 'Agriculture & Fisheries', 'കൃഷിയും മത്സ്യബന്ധനവും', 'chart-5', 'RiPlantLine', 15, '[]'),
  ('housing', 'Housing', 'ഭവനം', 'chart-1', 'RiHome4Line', 16, '[]'),
  ('public-safety', 'Public Safety', 'പൊതുസുരക്ഷ', 'chart-2', 'RiAlarmWarningLine', 17, '[
    {"key":"hazard_type","label":"Hazard type","type":"select","options":[
      {"value":"stray_dogs","label":"Stray dogs and rabies"},
      {"value":"wildlife","label":"Wildlife attack"},
      {"value":"unsafe_building","label":"Unsafe building"},
      {"value":"road_safety","label":"Road safety"},
      {"value":"other","label":"Other"}]}
  ]'),
  ('transparency-accountability', 'Transparency & Accountability', 'സുതാര്യതയും ഉത്തരവാദിത്തവും', 'chart-3', 'RiEyeOffLine', 18, '[]'),
  ('others', 'Others', 'മറ്റുള്ളവ', 'chart-4', 'RiMoreLine', 19, '[]');
