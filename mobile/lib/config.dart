const bool useMock = false;
const String baseUrl = String.fromEnvironment(
  'BASE_URL',
  defaultValue: 'https://laundryin.atisicloud.com',
);
const String dbName = String.fromEnvironment(
  'DB_NAME',
  defaultValue: 'odoo_20_laundryin',
);
