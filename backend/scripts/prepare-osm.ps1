param([string]$InputFile = 'elmina-study-osm.xml')
$ErrorActionPreference = 'Stop'
[xml]$map = Get-Content -Raw -LiteralPath $InputFile
$nodes = @{}
foreach ($n in $map.osm.node) { $nodes[[string]$n.id] = @{lat=[double]$n.lat; lon=[double]$n.lon} }
$elements = @(
    foreach ($way in $map.osm.way) {
        $tags = @{}
        foreach ($tag in $way.tag) { $tags[[string]$tag.k] = [string]$tag.v }
        if ($tags.ContainsKey('highway') -or $tags.ContainsKey('building') -or $tags.ContainsKey('leisure') -or $tags.ContainsKey('landuse') -or $tags.ContainsKey('water') -or $tags['natural'] -eq 'water') {
            $geometry = @($way.nd | ForEach-Object { $nodes[[string]$_.ref] })
            if ($geometry.Count -gt 1 -and $geometry -notcontains $null) {
                @{type='way'; id=[long]$way.id; tags=$tags; geometry=$geometry}
            }
        }
    }
)
New-Item -ItemType Directory -Path datasets -Force | Out-Null
@{
    bbox=@(101.502,3.172,101.522,3.187)
    retrievedAt=[DateTime]::UtcNow.ToString('o')
    query='https://www.openstreetmap.org/api/0.6/map?bbox=101.502,3.172,101.522,3.187'
    osm3s=@{timestamp_osm_base=[string]$map.osm.meta.osm_base}
    elements=$elements
} | ConvertTo-Json -Depth 30 -Compress | Set-Content -LiteralPath datasets/elmina-osm.json -Encoding utf8
Write-Output "Prepared $($elements.Count) mapped ways without contributor metadata."
