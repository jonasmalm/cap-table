# Calculations

Instructions for how to calculate different things

## Convertible


Caps
- Post-money cap (default)
- Pre-money cap
- Uncapped

Settings: 
- Inputs:
	- [Post-money cap/Pre-money cap/Uncapped]: [Money input if not uncapped]
	- Discount [0 to 100%]
	- Interest [Checkbox] [>0% input if checked]
	- (If interest) Days to conversion [>0 int]
	- Floor [Checkbox] [Valuation if checked]
	- Converted in [Click to connect to a priced round, like the ESOP automatic connection] (Only allow connections to priced rounds after the convertible, check how logic for automatic ESOP works)
- Outputs:
	- Convertible status
		- Conversion type [Floor, Cap, Non-cap]
		- Actual discount: (Round price - conversion price) / Round price in xx.xx%
		- Status
			- If not converted yet, status is amber
			- If type == non-cap and conversion price != round share price (1-discount) +- 0.5% --> Status is red
			- If (capType == post && conversionType == cap): new shares / post-money capitalization == total conversion amount / cap with some minor tolerance, otherwise red
			- If calculation errors or no convergence, status is red
			- Otherwise status is green
	- Round outputs
		- Conversion price
		- Pre-money
		- Total converted
		- Dilution (total conversion / connected round pre-money)
	

Columns:
- Investment
- (If interest)
	- Interest: calculated as principal x interest rate x days / 365
	- Total conversion amount = investment + interest
- New shares


Terms used
- Capitalization = # options + # shares
- Pre-money capitalization - the capitalization before conversion of all linked convertibles
- Post-money capitalization - the capitalization after conversion  of all linked convertibles

Per convertible calculation
- Calculate share prices (1-3 prices)
	- Non-cap conversion
		- Calculate total economic value: For all convertibles converting in the round do:
			- Convertible economic value = Round pre-money (from round module) x new shares created by this convertible / post-money capitalization
			- Total economic value is the sum of all of these from all convertibles converting in the same round
		- Round share price = (round pre money - total economic value) / pre-money capitalization
			(If round share price becomes negative, set convertible status to red, warn with an overlay (as in X) and stop calculations
		- Conversion share price = round price x (1 - discount)
			(If no discount, set discount to 0)
	- Cap conversion (skip if uncapped)
		- Pre-money cap price (if pre capped)
			- Share price = pre-money cap / pre-money capitalization
		- Post-money cap price (if post capped)
			- Calculate dilution: For all post money SAFEs converting in this round do:
				- Dilution += Total converting ammount / post cap
				(Note that this is done for ALL post-money SAFEs converting in the round. If there are other post-money cap convertibles connected to the same priced round, calculate total economic value based on all of these)
			- Calculate no. shares not post cap = # shares created by all options not included in the dilution calculations above
			- Post-money capitalization i.e. number of shares after conversion = (pre-money capitalization + non-post cap shares) / (1-dilution)
			- Share price = post-money cap price / post-money capitalization
	- Floor price (if convertible has floor)
		- Floor price = floor / pre-money capitalization
- Select the share price (Some won't have floor, some won't have cap)
	- Convertible share price = ROUND( MAX(floorPrice, MIN(nonCapPrice, capPrice)), PRICED_ROUND_CONFIG.NO_DECIMALS)
- Calculate new shares
	- For each investor line, calculate new shares
		- New shares = ROUNDDOWN(total conversion amount / convertible share price, 0)

How to calculate:
- As share prices depend on each other, this will have to be run iteratively to converge over time
- While thisPostMoneyCapitalization != postMoneyCapitalizationTwoTurnsAgo AND iterations < 100:
	- For conv in connectedConvertibles:
		- Calculate share prices
		- Select share price
		- Calculate # new shares
- (If you think of a better convergence measure than comparing capitalization, please suggest it!)


## Priced round

Pro-rata is opt-in (settings checkbox, default off). When off, the Pro-rata and Lead columns are hidden and every target investment is entered manually. When on, there are two modes (default Target size):
- On top: pro-rata holders invest on top of the round to keep their ownership
	- Pro-rata = total invested (outputs) x ownership %
	(This updates the total invested, so it runs calculation iterations until it converges)
- Target size: user sets a target round size; a Lead column appears
	- Pro-rata holders: pro-rata base fraction x target round size
	- Lead investors: (target round size - SUM(target investment of all non-lead investors)) / no. of leads
	- Other investors: entered manually
	- Error (blocking): a shareholder marked both Lead and Pro-rata
	- Warning: non-lead investments exceed the target round size (lead allocation clamped to 0)
	- Warning: no lead marked (round total is the sum of the other investments)
	- With target-dilution valuation, the target round size is used as the total target invested

Columns
- Pro-rata (checkmark, shown when pro-rata is enabled); populates the target investment field and makes it uneditable
- Lead (checkmark, shown in Target size mode); populates the target investment field and makes it uneditable
- Target investment (input column): How much each investor wants to invest (not editable for ESOP rows)
- New shares: ROUNDDOWN(target / share price; 0)
- Actual investment: new shares x share price

Settings pane:
-Inputs:
	- Valuation input (target pre or target dilution)
	- Share price decimals (default 2): from 0 to 4
	- Pro-rata (checkbox, default off). When on:
		- Pro-rata mode: Target size (default) or On top
		- Pro-rata based on fully diluted or non-fully diluted (default non-fully diluted)
		- Target round size (Target size mode only)
- Outputs:
	- Share price
	- Pre-money (actual)
	- Total invested (actual)
	- Post money (pre + total invested)
	- Dilution (total invested / post money)

Ways to calculate valuation (dropdown menu):
- Target pre-money:
	- User sets a number they want the pre-money to be
	- System calculates share price as ROUND(target pre / (shares+options), 2)
	- System calculates actual pre-money as (shares + options) x share price
- Target dilution
	- User sets target dilution (0.01 to 1, default 20%)
	- Given total target invested, system calculates target pre as:
		target pre = total target invested / dilution - total target invested
	- Calculation is run as above