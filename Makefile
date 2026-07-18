.DEFAULT_GOAL := help

.PHONY: help install init dev build start up down restart logs ps shell health test test-e2e typecheck lint lint-fix format-check format deadcode audit qa qa-full clean

help: ## Показать доступные команды
	@awk 'BEGIN {FS = ":.*## "; printf "Usage: make <target>\n\n"} /^[a-zA-Z0-9_-]+:.*## / {printf "  %-14s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

install: ## Установить зависимости из package-lock.json
	npm ci

init: install ## Установить зависимости и запустить production-контейнер
	docker compose up --build -d

dev: ## Запустить backend и frontend в watch-режиме
	npm run dev

build: ## Собрать backend и production frontend
	npm run build

start: build ## Запустить локальную production-сборку
	npm start

up: ## Запустить Docker-контейнер
	docker compose up -d

down: ## Остановить Docker-контейнер
	docker compose down

restart: ## Перезапустить Docker-контейнер
	docker compose restart

logs: ## Смотреть логи приложения
	docker compose logs -f

ps: ## Показать состояние приложения
	docker compose ps

shell: ## Открыть shell контейнера приложения
	docker compose exec app sh

health: ## Проверить health endpoint
	curl --fail --silent http://localhost:3000/api/health

test: ## Запустить unit и HTTP integration-тесты
	npm test

test-e2e: ## Запустить изолированный Playwright-сценарий
	npm run test:e2e

typecheck: ## Проверить типы backend, тестов и frontend
	npm run typecheck

lint: ## Запустить type-aware ESLint
	npm run lint

lint-fix: ## Применить безопасные исправления ESLint
	npm run lint:fix

format-check: ## Проверить форматирование Prettier
	npm run format:check

format: ## Отформатировать исходники через Prettier
	npm run format

deadcode: ## Найти неиспользуемые файлы, exports и зависимости
	npm run deadcode

audit: ## Проверить зависимости на известные уязвимости
	npm audit

qa: ## TypeScript + ESLint + Prettier + Knip + тесты + production build
	npm run qa

qa-full: ## Полный QA, включая Playwright e2e
	npm run qa:full

clean: ## Остановить контейнер и удалить артефакты сборки/тестов
	docker compose down --remove-orphans
	rm -rf dist coverage playwright-report test-results
