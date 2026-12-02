JSC := /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc
CLASP := ./node_modules/.bin/clasp

# DEPLOYMENT_ID はコミットしない .deploy.env に置く
-include .deploy.env

.PHONY: test deploy

test:
	$(JSC) gas/config.gs gas/parser.gs gas/main.gs gas/line.gs test/test.js

# lockfile の integrity と一致する依存だけを入れる
node_modules/.package-lock.json: package.json package-lock.json
	npm ci --include=dev

package-lock.json:
	@echo "package-lock.json がありません。初回だけ npm install で生成してコミットしてください"; exit 1

deploy: test node_modules/.package-lock.json
	@test -f .clasp.json || { echo ".clasp.json がありません（README の「デプロイ」を参照）"; exit 1; }
	@test -n "$(DEPLOYMENT_ID)" || { echo ".deploy.env に DEPLOYMENT_ID を設定してください"; exit 1; }
	$(CLASP) push --force
	$(CLASP) update-deployment $(DEPLOYMENT_ID) --description "$$(git describe --always --dirty)"
