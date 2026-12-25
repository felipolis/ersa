# A sentinel rewrites its own configuration, so it needs a copy it may change.
cat /config/sentinel.conf /secrets/sentinel.conf > /tmp/sentinel.conf
exec redis-server /tmp/sentinel.conf --sentinel --sentinel announce-ip "$(hostname -i)"
