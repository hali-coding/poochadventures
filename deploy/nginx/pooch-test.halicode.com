##
# pooch-test.halicode.com -- Pooch Adventures (test), on sysweb1.
# Static game in /var/www/pooch-test. Installed by .github/workflows/deploy.yaml.
##

server {
	server_name pooch-test.halicode.com;
	include snippets/https.conf;

	ssl_certificate /etc/letsencrypt/live/pooch-test/fullchain.pem;
	ssl_certificate_key /etc/letsencrypt/live/pooch-test/privkey.pem;

	include snippets/cloudflare.conf;
	access_log /var/log/nginx/pooch-test.access.log vhost;
	error_log /var/log/nginx/pooch-test.error.log;

	root /var/www/pooch-test;
	index index.html;

	# Locations add their own Cache-Control to these instead of replacing them.
	add_header_inherit merge;
	add_header X-Robots-Tag "noindex" always;
	add_header X-Frame-Options "SAMEORIGIN" always;
	add_header X-Content-Type-Options "nosniff" always;
	add_header Referrer-Policy "strict-origin-when-cross-origin" always;
	add_header Permissions-Policy "geolocation=(), microphone=(), camera=()" always;
	# 'wasm-unsafe-eval' lets the Havok physics engine start. Babylon.js makes
	# images and workers from data: and blob: addresses.
	add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' data: blob:; worker-src 'self' blob:; frame-ancestors 'self'; base-uri 'self'; form-action 'self'" always;

	# File names contain a hash of the content, so they never change. No
	# "always" here: a 404 must not be kept for a year.
	location /assets/ {
		add_header Cache-Control "public, max-age=31536000, immutable";
		try_files $uri =404;
	}

	# Always checked again, so that a deployment shows at once.
	location / {
		add_header Cache-Control "no-cache" always;
		try_files $uri $uri/ =404;
	}
}
