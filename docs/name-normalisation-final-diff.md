# Name normalisation — FINAL diff for approval

Source: `src/data/brokers.json` (375 records) · generated 2026-12-23

Applies to the **display formatter** (`src/lib/format-broker-name.ts`). Stored `tradeName` and `name` values stay exactly as SEBI published them.

All 19 previously-ambiguous tokens are kept UPPER CASE, as you decided.

**87 of 375 display names change.**

| change class | records |
|---|---:|
| all-caps word to Title Case | 45 |
| (india) to (India) | 15 |
| Llp to LLP | 10 |
| AND to and | 9 |
| trailing punctuation trimmed | 3 |
| ONE to One | 2 |
| acronym restored | 2 |
| TECH to Tech | 1 |

---

## all-caps word to Title Case (45)

| reg no | before | after |
|---|---|---|
| INZ000218037 | DHAN Stock & Share Brokers Private Limited | **Dhan Stock & Share Brokers Private Limited** |
| INZ000156038 | Alice BLUE Financial Services Private Limited | **Alice Blue Financial Services Private Limited** |
| INZ000161633 | AXIS Securities Limited | **Axis Securities Limited** |
| INZ000200338 | B D SHAH Securities Limited | **B D Shah Securities Limited** |
| INZ000302434 | SHRI Krishna Share Brokers Private Limited | **Shri Krishna Share Brokers Private Limited** |
| INZ000206539 | ARCH Finance Ltd | **Arch Finance Ltd** |
| INZ000269735 | Amrapali Capital & Finance Ser Ltd. | **Amrapali Capital & Finance SER Ltd.** |
| INZ000257435 | AXIS BANK Limited | **Axis Bank Limited** |
| INZ000229812 | ARUN Porecha | **Arun Porecha** |
| INZ000226812 | Chhotalal Devchand Parikh & SON | **Chhotalal Devchand Parikh & Son** |
| INZ000253531 | D. P. VORA Securities Pvt. Ltd. | **D. P. Vora Securities Pvt. Ltd.** |
| INZ000206637 | M. P. VORA Shares & Securities Private Limited | **M. P. Vora Shares & Securities Private Limited** |
| INZ000311839 | ACME Capital Market Limited | **Acme Capital Market Limited** |
| INZ000300631 | Share WISE Equity Brokers Pvt.Ltd. | **Share Wise Equity Brokers Pvt.Ltd** |
| INZ000318730 | APEX Fingrow Private Limited | **Apex Fingrow Private Limited** |
| INZ000245833 | Bhansali Value  Creations Private Limited | **Bhansali Value Creations Private Limited** |
| INZ000179035 | DB (international) Stock Brokers Limited | **DB (International) Stock Brokers Limited** |
| INZ000293234 | JUMP Trading Financial India Private Limited | **Jump Trading Financial India Private Limited** |
| INZ000180832 | PACE Stock Broking Services Private Limited | **Pace Stock Broking Services Private Limited** |
| INZ000163631 | PURE Broking Private Limited | **Pure Broking Private Limited** |
| INZ000167335 | SHAH Investor's HOME Limited | **Shah Investor's HOME Limited** |
| INZ000232018 | ADI LIM Bilimoria | **Adi LIM Bilimoria** |
| INZ000280133 | AMIT Jasani Financial Services Pvt. Ltd. | **Amit Jasani Financial Services Pvt. Ltd.** |
| INZ000244134 | AMIT Nalin Securities Pvt.Ltd. | **Amit Nalin Securities Pvt.Ltd** |
| INZ000230731 | AMIT Sahita Finance Pvt. Ltd. | **Amit Sahita Finance Pvt. Ltd.** |
| INZ000246833 | AMOL Financial Services Private Limited | **Amol Financial Services Private Limited** |
| INZ000228615 | Anand AJAY Securities | **Anand Ajay Securities** |
| INZ000261612 | Ashish VAID | **Ashish Vaid** |
| INZ000186336 | ASIT C.Mehta Investment Interrmediates Limited | **Asit C.Mehta Investment Interrmediates Limited** |
| INZ000189931 | AXIS Capital Limited | **Axis Capital Limited** |
| INZ000296432 | BLUE Daimond Properties Pvt Ltd | **Blue Daimond Properties Pvt Ltd** |
| INZ000279135 | Canara BANK Securities Limited | **Canara Bank Securities Limited** |
| INZ000224834 | Chimanlal Maneklal Securities(p)ltd | **Chimanlal Maneklal Securities(P)Ltd** |
| INZ000157134 | CIMB Securities ( India ) Private Limited | **CIMB Securities (India) Private Limited** |
| INZ000242934 | Darashaw Securities  Pvt. Ltd. | **Darashaw Securities Pvt. Ltd.** |
| INZ000272027 | DEAL Depot Equities | **Deal Depot Equities** |
| INZ000266039 | DEEP Financial Consultants Pvt. Ltd. | **Deep Financial Consultants Pvt. Ltd.** |
| INZ000292836 | ENAM Holdings Private Limited | **Enam Holdings Private Limited** |
| INZ000312132 | ENAM Investment & Services Private Limited | **Enam Investment & Services Private Limited** |
| INZ000162538 | Excel DEBT Broking Private Limited | **Excel Debt Broking Private Limited** |
| INZ000282138 | G DAS Capital Markets Private Limited | **G Das Capital Markets Private Limited** |
| INZ000222017 | Hemendrakumar Kesharichand SHAH | **Hemendrakumar Kesharichand Shah** |
| INZ000163333 | J G A SHAH Share Brokers P Ltd | **J G A Shah Share Brokers P Ltd** |
| INZ000209538 | J. G. SHAH Financial Consultants Private Limited | **J. G. Shah Financial Consultants Private Limited** |
| INZ000272139 | JADE Securities Pvt. Ltd. | **Jade Securities Pvt. Ltd.** |

## (india) to (India) (15)

| reg no | before | after |
|---|---|---|
| INZ000163138 | Mirae Asset Capital Markets (india) Private Limited | **Mirae Asset Capital Markets (India) Private Limited** |
| INZ000170434 | Acumen Capital Market (india) Limited | **Acumen Capital Market (India) Limited** |
| INZ000161234 | Balance Equity Broking (india) Pvt. Ltd | **Balance Equity Broking (India) Pvt. Ltd** |
| INZ000255633 | Nomura Financial Advisory & Securities (india) Pvt. Ltd. | **Nomura Financial Advisory & Securities (India) Pvt. Ltd.** |
| INZ000213537 | Sanford C.Bernstein (india) Private Limited | **Sanford C.Bernstein (India) Private Limited** |
| INZ000181536 | ARYA Fin-Trade Services (india) Private Limited | **Arya Fin-Trade Services (India) Private Limited** |
| INZ000170932 | Parker Derivatives (india)  Private Limited | **Parker Derivatives (India) Private Limited** |
| INZ000269539 | Barclays Securities (india) Private Limited | **Barclays Securities (India) Private Limited** |
| INZ000165931 | Capstocks & Securities (india) Pvt. Ltd. | **Capstocks & Securities (India) Pvt. Ltd.** |
| INZ000287035 | Derivium Tradition Securities (india) Private Limited | **Derivium Tradition Securities (India) Private Limited** |
| INZ000005637 | FOUR Dimensions Securities (india) Limited | **Four Dimensions Securities (India) Limited** |
| INZ000277034 | Goldman Sachs (india) Securities Private Limited | **Goldman Sachs (India) Securities Private Limited** |
| INZ000095737 | Integrated Enterprises (india) Private Limited | **Integrated Enterprises (India) Private Limited** |
| INZ000217730 | Interactive Brokers (india) Private Limited | **Interactive Brokers (India) Private Limited** |
| INZ000007138 | Investec Capital Services (india) Private Limited | **Investec Capital Services (India) Private Limited** |

## Llp to LLP (10)

| reg no | before | after |
|---|---|---|
| INZ000324155 | PJP Stock Broking Llp | **PJP Stock Broking LLP** |
| INZ000315955 | Karamazov Quants Llp | **Karamazov Quants LLP** |
| INZ000002261 | Graviton Research Capital Llp | **Graviton Research Capital LLP** |
| INZ000011262 | Irage Broking Services Llp | **Irage Broking Services LLP** |
| INZ000176759 | Mathisys Quantcap Llp | **Mathisys Quantcap LLP** |
| INZ000299350 | QI Brokerage Llp | **QI Brokerage LLP** |
| INZ000327155 | Fortufusion Stock Broking Services Llp | **Fortufusion Stock Broking Services LLP** |
| INZ000308458 | 9 Capital Consultants Llp | **9 Capital Consultants LLP** |
| INZ000159635 | Concept Shares & Securities Llp | **Concept Shares & Securities LLP** |
| INZ000310451 | Deltamark Partners Llp | **Deltamark Partners LLP** |

## AND to and (9)

| reg no | before | after |
|---|---|---|
| INZ000170832 | Anand Rathi Share AND Stock Brokers Limited | **Anand Rathi Share and Stock Brokers Limited** |
| INZ000173635 | Affluence Shares AND Stocks Private Limited | **Affluence Shares and Stocks Private Limited** |
| INZ000174730 | Marwadi Shares AND Finance Limited | **Marwadi Shares and Finance Limited** |
| INZ000232336 | Anvil Share AND Stock Broking Private Limited | **Anvil Share and Stock Broking Private Limited** |
| INZ000219037 | BABA Bhoothnath Trade AND Commerce Limited | **Baba Bhoothnath Trade and Commerce Limited** |
| INZ000323934 | DJS Stock AND Shares Limited | **DJS Stock and Shares Limited** |
| INZ000279232 | FRR Shares AND Securities Limited | **FRR Shares and Securities Limited** |
| INZ000187530 | HPMG Shares AND Securities Private Limited | **HPMG Shares and Securities Private Limited** |
| INZ000234533 | HSBC Securities AND Capital Markets (india) Pvt. Ltd. | **HSBC Securities and Capital Markets (India) Pvt. Ltd.** |

## trailing punctuation trimmed (3)

| reg no | before | after |
|---|---|---|
| INZ000200137 | Kotak Securities Limited. | **Kotak Securities Limited** |
| INZ000233437 | D.K.Modi Securities Pvt.Ltd. | **D.K.Modi Securities Pvt.Ltd** |
| INZ000200531 | Navkar Share & Stock Brokers Private Limited. | **Navkar Share & Stock Brokers Private Limited** |

## ONE to One (2)

| reg no | before | after |
|---|---|---|
| INZ000161534 | Angel ONE Limited | **Angel One Limited** |
| INZ000183738 | Divya Capital ONE Private Limited | **Divya Capital One Private Limited** |

## acronym restored (2)

| reg no | before | after |
|---|---|---|
| INZ000183631 | Icici Securities Limited | **ICICI Securities Limited** |
| INZ000200032 | Sbicap Securities Limited | **SBICAP Securities Limited** |

## TECH to Tech (1)

| reg no | before | after |
|---|---|---|
| INZ000301838 | Groww Invest TECH Private Limited | **Groww Invest Tech Private Limited** |

