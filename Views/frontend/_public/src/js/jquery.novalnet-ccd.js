/**
 * Novalnet payment plugin
 *
 * @author       Novalnet
 * @package      NovalPayment
 * @copyright(C) Novalnet. All rights reserved. <https://www.novalnet.de/>
 * @license https://www.novalnet.de/payment-plugins/kostenlos/lizenz GNU General Public License
 */

(function ($, window, document) {
    'use strict';

    var csrfReady = 'plugin/swCsrfProtection/init';
    var activeCcd;
    var selectionRefreshing = false;

    $.plugin('novalnetCcd', {
        init: function () {
            this.form = this.$el.closest('#shippingPaymentForm')[0];
            if (!this.form) {
                return;
            }

            activeCcd = this;
            this.url = this.$el.attr('data-secci-url');
            this.payment = this.$el.attr('data-payment');
            this.company = this.$el.attr('data-company');
            this.allowB2b = this.$el.attr('data-allow-b2b') === '1';
            this.$widget = this.$el.find('[id$="-ccd-info"]');
            this.$widget = this.$el.find('[id$="-ccd-info"]').css({
                paddingLeft: '34px',
                paddingTop: '5px'
            });
            this.$cycle = $(this.form).find('select[name="' + this.payment + 'FormData[duration]"]');
            this.submitHandler = $.proxy(this.guardSubmit, this);
            this.form.addEventListener('submit', this.submitHandler, true);
            this._on($(this.form), 'submit', $.proxy(function (event) {
                if (!event.originalEvent) {
                    this.guardSubmit(event);
                }
            }, this));
            this._on(this.$cycle, 'change', $.proxy(this.check, this));
            var me = this;
            this._on($(window), 'pageshow', $.proxy(function (event) {
                var restored = event.originalEvent && event.originalEvent.persisted;
                if (!restored && !me.$cycle.length) {
                    return;
                }

                window.setTimeout(function () {
                    if (me.form && (restored || me.checkedCycle !== (me.$cycle.val() || ''))) {
                        me.resetCycleAndCheck();
                    }
                }, 0);
            }, this));
            $(function () {
                if (me.form) {
                    me.resetCycleAndCheck();
                }
            });
        },

        resetCycleAndCheck: function () {
            if (this.$cycle.length) {
                var options = this.$cycle.children('option:not(:disabled)');
                var defaultCycle = options.filter('[selected]').first().val() || options.first().val();
                if (defaultCycle) {
                    this.$cycle.val(defaultCycle).trigger('change');
                    return;
                }
            }

            this.check();
        },

        check: function () {
            var me = this;
            me.cancelCheck();
            me.checkedCycle = me.$cycle.val() || '';
            me.classification = null;
            me.destroyWidget();

            if (!me.allowB2b || !me.company || me.hasCompanyValidator()) {
                me.checkEligibility();
                return;
            }
            
            var companyCheck = $.ajax({
                url: 'https://cdn.novalnet.de/js/v2/NovalnetUtility.js',
                dataType: 'script',
                cache: true,
                timeout: 20000
            });
            me.companyCheck = companyCheck;
            companyCheck.always(function () {
                if (me.companyCheck === companyCheck) {
                    me.companyCheck = null;
                    me.checkEligibility();
                }
            });
        },

        hasCompanyValidator: function () {
            return window.NovalnetUtility && typeof window.NovalnetUtility.isValidCompanyName === 'function';
        },

        checkEligibility: function () {
            var me = this;
            var validCompany = me.allowB2b && me.company && me.hasCompanyValidator()
                ? window.NovalnetUtility.isValidCompanyName(me.company)
                : false;

            if (validCompany) {
                me.markNonCcd();
                return;
            }

            if (!window.CSRF || window.CSRF.checkToken()) {
                me.requestEligibility();
                return;
            }

            me.csrfHandler = function () {
                me.cancelCheck();
                me.requestEligibility();
            };
            $.subscribe(csrfReady, me.csrfHandler);
            me.csrfTimer = window.setTimeout(function () {
                me.cancelCheck();
                me.markNonCcd();
            }, 20000);
        },

        requestEligibility: function () {
            var me = this;

            me.checkRequest = me.requestContract('EVALUATE').done(function (response) {
                if (!response || response.success !== true) {
                    me.markNonCcd();
                    return;
                }
                if (response.required === false) {
                    me.markNonCcd();
                } else if (response.required === true && response.paymentType && response.billingEmail) {
                    me.paymentType = response.paymentType;
                    me.loadWidget(response.billingEmail, response.language);
                } else {
                    me.markNonCcd();
                }
            }).fail(function (xhr, status) {
                if (status !== 'abort') {
                    me.markNonCcd();
                }
            }).always(function () {
                me.checkRequest = null;
            });
        },

        requestContract: function (mode, signal, sendMail) {
            if (signal && signal.aborted) {
                return $.Deferred().reject(null, 'abort').promise();
            }

            var request = $.ajax({
                url: this.url,
                type: 'POST',
                dataType: 'json',
                timeout: 20000,
                data: {
                    payment_name: this.payment,
                    processing_mode: mode,
                    cycle: this.$cycle.val() || '',
                    send_mail: sendMail ? 1 : 0
                }
            });

            if (signal) {
                var abortRequest = function () {
                    request.abort();
                };
                signal.addEventListener('abort', abortRequest);
                request.always(function () {
                    signal.removeEventListener('abort', abortRequest);
                });
                if (signal.aborted) {
                    abortRequest();
                }
            }

            return request;
        },

        loadWidget: function (billingEmail, language) {
            var me = this;

            if (typeof NovalnetConsumerCreditDirective === 'function') {
                me.mountWidget(billingEmail, language);
                return;
            }

            me.sdkRequest = $.getScript('https://cdn.novalnet.de/js/v2/ccd.lib.v2.js', function () {
                me.mountWidget(billingEmail, language);
            });
            var sdkTimer = window.setTimeout(function () {
                me.sdkRequest.abort('timeout');
            }, 20000);
            me.sdkRequest.fail(function (xhr, status) {
                if (status !== 'abort') {
                    me.markNonCcd();
                }
            }).always(function () {
                window.clearTimeout(sdkTimer);
                me.sdkRequest = null;
            });
        },

        mountWidget: function (billingEmail, language) {
            var me = this;
            var documentGenerated = false;

            if (typeof NovalnetConsumerCreditDirective !== 'function') {
                me.markNonCcd();
                return;
            }
            try {
                me.widget = new NovalnetConsumerCreditDirective({
                    getFromCustomer: false,
                    billingEmail: billingEmail,
                    language: language,
                    methods: [{
                        payment_type: me.paymentType,
                        blockSelector: '#' + me.$widget.attr('id'),
                    }],
                    onCheckEligibility: function (context, done) {
                        done({ status: 'SUCCESS', required: true });
                    },
                    onFetchDocument: function (context, done) {
                        me.requestContract('GENERATE', context.signal).done(function (response) {
                            if (response && response.success === true && response.documentUrl) {
                                documentGenerated = true;
                                done({ status: 'SUCCESS', pdfUrl: response.documentUrl });
                            } else {
                                done({ status: 'FAILED' });
                                me.markNonCcd();
                            }
                        }).fail(function (xhr, status) {
                            done({ status: 'FAILED' });
                            if (status !== 'abort') {
                                me.markNonCcd();
                            }
                        });
                    },
                    onSendMail: function (details, done) {
                        if (details.email && details.email !== billingEmail) {
                            done({ status: 'FAILED' });
                            return;
                        }
                        me.requestContract('GENERATE', details.signal, true).done(function (response) {
                            var sent = response && response.success === true;
                            done({ status: sent ? 'SUCCESS' : 'FAILED' });
                            if (!sent) {
                                me.markNonCcd();
                            }
                        }).fail(function (xhr, status) {
                            done({ status: 'FAILED' });
                            if (status !== 'abort') {
                                me.markNonCcd();
                            }
                        });
                    },
                    onError: function (error, context) {
                        var pdfAction = context && (context.action === 'download' || context.action === 'preview');
                        if (me.widget === widget && !(pdfAction && documentGenerated)) {
                            me.markNonCcd();
                        }
                    }
                });

                var widget = me.widget;
                widget.checkEligibility(me.paymentType).then(function () {
                    if (me.widget !== widget) {
                        return;
                    }
                    if (!widget.mountAll().some(function (method) { return method.mounted; })) {
                        me.markNonCcd();
                        return;
                    }
                    me.widgetMounted = true;
                    me.$widget.prop('hidden', false);
                }).catch(function () {
                    if (me.widget === widget) {
                        me.markNonCcd();
                    }
                });
            } catch (error) {
                me.markNonCcd();
            }
        },

        guardSubmit: function (event) {
            if (this.classification === 'NON_CCD' || (this.widgetMounted && this.widget.canProceed(this.paymentType))) {
                return;
            }

            event.preventDefault();
            event.stopImmediatePropagation();
            if (this.widgetMounted) {
                this.$widget.focus();
            }
        },

        markNonCcd: function () {
            this.classification = 'NON_CCD';
            this.destroyWidget();
        },

        cancelCheck: function () {
            var companyCheck = this.companyCheck;
            if (companyCheck) {
                this.companyCheck = null;
                companyCheck.abort();
            }
            if (this.csrfHandler) {
                $.unsubscribe(csrfReady, this.csrfHandler);
                window.clearTimeout(this.csrfTimer);
                this.csrfHandler = null;
            }
            if (this.checkRequest) {
                this.checkRequest.abort();
            }
            if (this.sdkRequest) {
                this.sdkRequest.abort();
            }
        },

        destroyWidget: function () {
            this.widgetMounted = false;
            var widget = this.widget;
            this.widget = null;
            if (widget && typeof widget.destroy === 'function') {
                widget.destroy();
            }
            this.$widget.prop('hidden', true).empty();
        },

        destroy: function () {
            if (activeCcd === this) {
                activeCcd = null;
            }
            if (this.form) {
                this.form.removeEventListener('submit', this.submitHandler, true);
                this.form = null;
                this.cancelCheck();
                this.destroyWidget();
            }
            this._destroy();
        }
    });

    window.StateManager.addPlugin('.novalnet-ccd', 'novalnetCcd');
    $.subscribe('plugin/swShippingPayment/onInputChangedBefore', function () {
        selectionRefreshing = true;
        if (activeCcd) {
            activeCcd.destroy();
        }
    });
    $.subscribe('plugin/swShippingPayment/onInputChanged', function () {
        selectionRefreshing = false;
        window.StateManager.updatePlugin('.novalnet-ccd', 'novalnetCcd');
    });
    document.addEventListener('submit', function (event) {
        if (selectionRefreshing && event.target.id === 'shippingPaymentForm') {
            event.preventDefault();
            event.stopImmediatePropagation();
        }
    }, true);
})(jQuery, window, document);
