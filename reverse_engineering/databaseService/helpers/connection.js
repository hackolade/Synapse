const sql = require('mssql');
const { UsernamePasswordCredential } = require('@azure/identity');
const { hckFetchAzureCoreHttpClient } = require('@hackolade/fetch');
const { logAuthTokenInfo, logConnectionHostAndUsername } = require('../../helpers/logInfo');
const { getMfaAccessToken } = require('../../helpers/mfaAccessToken');

class Connection {
	constructor({ logger }) {
		this.logger = logger;
	}

	async connect() {}
}

class ConnectionStringConnection extends Connection {
	constructor({ connectionInfo, logger }) {
		super({ logger });
		this.connectionInfo = connectionInfo;
	}

	async connect() {
		logConnectionHostAndUsername({ authMethod: this.connectionInfo.authMethod, logger: this.logger });
		return sql.connect(this.connectionInfo.connectionString);
	}
}

class UsernamePasswordConnection extends Connection {
	constructor({ commonConfig, credentialsConfig, connectionInfo, logger }) {
		super({ logger });
		this.connectionInfo = connectionInfo;
		this.commonConfig = commonConfig;
		this.credentialsConfig = credentialsConfig;
	}

	async connect() {
		logConnectionHostAndUsername({
			hostname: this.commonConfig.hostName,
			username: this.credentialsConfig.user,
			authMethod: this.connectionInfo.authMethod,
			logger: this.logger,
		});
		return sql.connect({
			...this.commonConfig,
			...this.credentialsConfig,
			options: {
				encrypt: true,
				enableArithAbort: true,
			},
		});
	}
}

class AzureActiveDirectoryMFAConnection extends Connection {
	constructor({ connectionInfo, commonConfig, logger, app }) {
		super({ logger });
		this.connectionInfo = connectionInfo;
		this.commonConfig = commonConfig;
		this.app = app;
	}

	async connect() {
		const token = await getMfaAccessToken({
			app: this.app,
			connectionInfo: this.connectionInfo,
			logger: this.logger,
		});
		logAuthTokenInfo({ token, logger: this.logger });
		logConnectionHostAndUsername({ authMethod: this.connectionInfo.authMethod, logger: this.logger });
		return sql.connect({
			...this.commonConfig,
			options: {
				encrypt: true,
				enableArithAbort: true,
			},
			authentication: {
				type: 'azure-active-directory-access-token',
				options: {
					token,
				},
			},
		});
	}
}

class AzureActiveDirectoryUsernamePasswordConnection extends Connection {
	constructor({ connectionInfo, commonConfig, credentialsConfig, tenantId, clientId, logger }) {
		super({ logger });
		this.connectionInfo = connectionInfo;
		this.commonConfig = commonConfig;
		this.credentialsConfig = credentialsConfig;
		this.tenantId = tenantId;
		this.clientId = clientId;
	}

	async connect() {
		logConnectionHostAndUsername({
			hostname: this.commonConfig.hostName,
			username: this.connectionInfo.userName,
			authMethod: this.connectionInfo.authMethod,
			logger: this.logger,
		});
		return sql.connect({
			...this.commonConfig,
			...this.credentialsConfig,
			options: {
				encrypt: true,
				enableArithAbort: true,
			},
			authentication: {
				// The driver's 'azure-active-directory-password' type doesn't accept an HTTP client
				type: 'token-credential',
				options: {
					credential: new UsernamePasswordCredential(
						this.tenantId,
						this.clientId,
						this.connectionInfo.userName,
						this.connectionInfo.userPassword,
						{ httpClient: hckFetchAzureCoreHttpClient() },
					),
				},
			},
		});
	}
}

/**
 *
 * @param {{
 * 	authMethod,
 * 	connectionInfo,
 *  commonConfig,
 *	credentialsConfig,
 *	tenantId,
 * 	clientId,
 *  app,
 *	logger,
 * }} param
 * @returns {Promise<object>}
 */
const getConnection = ({ authMethod, ...data }) => {
	switch (authMethod) {
		case 'Username / Password':
			return new UsernamePasswordConnection(data);
		case 'Azure Active Directory (MFA)':
			return new AzureActiveDirectoryMFAConnection(data);
		case 'Azure Active Directory (Username / Password)':
			return new AzureActiveDirectoryUsernamePasswordConnection(data);
		default:
			return new ConnectionStringConnection(data);
	}
};

module.exports = {
	getConnection,
};
