CREATE TABLE `publisher_accounts` (
	`id` varchar(36) NOT NULL,
	`platform` enum('zhihu','baijiahao','toutiao','sohu') NOT NULL,
	`account` varchar(160) NOT NULL,
	`label` varchar(160),
	`status` enum('unknown','ready','authentication_required','error') NOT NULL DEFAULT 'unknown',
	`last_checked_at` timestamp,
	`last_error` text,
	`active` boolean NOT NULL DEFAULT true,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `publisher_accounts_id` PRIMARY KEY(`id`),
	CONSTRAINT `publisher_accounts_platform_account_unique` UNIQUE(`platform`,`account`)
);
