.PHONY: install dev build test lint e2e cover check

install:
	npm ci

dev:
	npm run dev

build:
	npm run build

test:
	npm test

lint:
	npm run typecheck
	npm run lint

cover:
	npm run coverage

e2e: build
	npm run e2e

check: lint test e2e
