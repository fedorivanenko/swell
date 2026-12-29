PORT ?= 8420
.PHONY: build bake test serve
build:
	blood check
	blood build swell.wasm --target wasm32-unknown-unknown --emit cdylib --release --opt 3 -o web/swell.wasm
bake: build
	node tools/bake.mjs
test: build
	blood test
	node tools/check.mjs
serve:
	python3 tools/serve.py $(PORT)
