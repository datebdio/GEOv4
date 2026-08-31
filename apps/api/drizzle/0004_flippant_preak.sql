CREATE TABLE `provider_configs` (
	`id` varchar(36) NOT NULL,
	`name` varchar(160) NOT NULL,
	`kind` enum('openai-compatible','anthropic','gemini') NOT NULL,
	`base_url` varchar(500),
	`default_model` varchar(160) NOT NULL,
	`encrypted_api_key` text NOT NULL,
	`input_cost_micros_per_million` int NOT NULL DEFAULT 0,
	`output_cost_micros_per_million` int NOT NULL DEFAULT 0,
	`active` boolean NOT NULL DEFAULT true,
	`last_test_status` enum('unknown','ok','error') NOT NULL DEFAULT 'unknown',
	`last_test_at` timestamp,
	`last_error` text,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `provider_configs_id` PRIMARY KEY(`id`),
	CONSTRAINT `provider_configs_name_unique` UNIQUE(`name`)
);
--> statement-breakpoint
ALTER TABLE `detection_runs` ADD `input_tokens` int;--> statement-breakpoint
ALTER TABLE `detection_runs` ADD `output_tokens` int;--> statement-breakpoint
ALTER TABLE `detection_runs` ADD `estimated_cost_micros` int;