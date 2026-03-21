## Priced round

Columns
- Pro-rata (checkmark); populates the target investment field and makes it uneditable
	- Pro-rata is calculated as total invested (outputs) x ownership %
	(Note that this will update the total invested, so let's run a few calculation iterations for it to sync up fully)
- Target investment (input column): How much each investor wants to invest (not editable for ESOP rows)
- New shares: ROUNDDOWN(target / share price; 0)
- Actual investment: new shares x share price

Settings pane:
-Inputs:
	- Valuation input (target pre or target dilution)
	- Share price decimals (default 2): from 0 to 4
	- Pro-rata based on fully diluted or non-fully diluted (default non-fully diluted)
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