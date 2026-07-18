.DEFAULT_GOAL := help

.PHONY: help up down logs qa

help: ## Показать доступные команды
	@awk 'BEGIN {FS = ":.*## "; printf "Usage: make <target>\n\n"} /^[a-zA-Z0-9_-]+:.*## / {printf "  %-8s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

up: ## Собрать и запустить приложение в Docker
	docker compose up --build -d

down: ## Остановить приложение
	docker compose down

logs: ## Смотреть логи приложения
	docker compose logs -f

qa: ## Запустить все проверки, включая браузерный e2e
	npm run qa:full
