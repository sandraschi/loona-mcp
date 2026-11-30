# Per-repo fleet start config for loona-mcp
# Backend HTTP: 11069, Frontend Vite: 11070
@{
    Name         = 'loona-mcp'
    BackendPort  = 11069
    FrontendPort = 11070
    HealthPath   = '/health'
    WebRoot      = 'webapp'
    Backend = @{
        Kind          = 'uvicorn'
        UvicornTarget = 'loona_mcp.server:app'
        SyncExtras    = @('dev')
        SyncOnStart   = $true
        Env           = @{ LOONA_MCP_PORT = '11069' }
    }
    Frontend = @{
        Kind           = 'vite-npm'
        PackageManager = 'npm'
        PortEnvVar     = 'VITE_PORT'
        ApiTargetEnv   = 'VITE_API_TARGET'
    }
}
