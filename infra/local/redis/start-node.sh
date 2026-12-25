# Asks who the primary is before starting, so a node that comes back never takes the place of
# the one that was chosen while it was away.
me=$(hostname -i)
primary=10.48.37.11
for sentinel in sentinel-1 sentinel-2 sentinel-3; do
  found=$(timeout 1 redis-cli -h "$sentinel" -p 26379 sentinel get-master-addr-by-name ersa 2>/dev/null | head -1)
  case "$found" in 10.*) primary=$found && break ;; esac
done
set -- /config/node.conf --replica-announce-ip "$me"
[ "$primary" = "$me" ] || set -- "$@" --replicaof "$primary" 6379
exec redis-server "$@"
